import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { ImagemInvalida, LADO_PRESENTE, MAX_UPLOAD_BYTES, salvarImagem } from './uploads.ts';

// Copies a photo from the internet to the site (the MCP's "foto" with a link): the site downloads it,
// re-encodes it like an upload (salvarImagem) and serves its own copy, so the list doesn't depend on
// the other site keeping the image.
//
// Since the address comes from outside, the download never reaches the server's own network (SSRF):
// every address the name resolves to is checked when connecting (also after each redirect), so a
// name that points to 127.0.0.1, the Docker network or the cloud's metadata service is refused.
export class FotoIndisponivel extends Error {}

const BLOQUEADOS = new BlockList();
for (const [rede, prefixo] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) {
  BLOQUEADOS.addSubnet(rede, prefixo, 'ipv4');
}
// (No ::ffff:0:0/96 here: in a BlockList that rule also matches every IPv4 address. IPv4 written as
// IPv6 is handled in enderecoPublico.)
for (const [rede, prefixo] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['100::', 64], ['2001:db8::', 32], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) {
  BLOQUEADOS.addSubnet(rede, prefixo, 'ipv6');
}

export function enderecoPublico(ip: string): boolean {
  const tipo = isIP(ip);
  if (!tipo) return false;
  // IPv4 written as IPv6 (::ffff:10.0.0.1) is judged as IPv4; in hex (::ffff:a00:1), refused.
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (v4) return isIP(v4) === 4 && !BLOQUEADOS.check(v4, 'ipv4');
  if (tipo === 6 && /^(0{0,4}:){0,5}:?ffff:/i.test(ip)) return false;
  return !BLOQUEADOS.check(ip, tipo === 4 ? 'ipv4' : 'ipv6');
}

// DNS lookup that refuses private addresses: used by the connection itself, so the name can't change
// to an internal address between a check and the download.
const lookupSeguro: LookupFunction = (hostname, opcoes, callback) => {
  dnsLookup(hostname, { ...opcoes, all: true }, (erro, enderecos) => {
    if (erro) return callback(erro, '', 0);
    const lista = enderecos as unknown as LookupAddress[];
    const ruim = lista.find((e) => !enderecoPublico(e.address));
    if (ruim || lista.length === 0) return callback(new FotoIndisponivel('Esse endereço não é de um site público.'), '', 0);
    if ((opcoes as { all?: boolean }).all) return (callback as unknown as (e: null, l: LookupAddress[]) => void)(null, lista);
    callback(null, lista[0].address, lista[0].family);
  });
};

const AGENTE = 'Mozilla/5.0 (compatible; site-casamento/1.0; +foto-da-lista-de-presentes)';

function baixar(url: URL, redirecionamentos = 0): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return reject(new FotoIndisponivel('O link da foto precisa começar com https://.'));
    if (url.username || url.password) return reject(new FotoIndisponivel('Link de foto com usuário e senha não é aceito.'));
    if (isIP(url.hostname.replace(/^\[|\]$/g, '')) && !enderecoPublico(url.hostname.replace(/^\[|\]$/g, ''))) {
      return reject(new FotoIndisponivel('Esse endereço não é de um site público.'));
    }
    const cliente = url.protocol === 'https:' ? https : http;
    const pedido = cliente.get(url, { lookup: lookupSeguro, headers: { 'user-agent': AGENTE, accept: 'image/*' }, timeout: 15_000 }, (resposta) => {
      const status = resposta.statusCode ?? 0;
      if (status >= 300 && status < 400 && resposta.headers.location) {
        resposta.resume();
        if (redirecionamentos >= 3) return reject(new FotoIndisponivel('O link da foto redireciona demais.'));
        return baixar(new URL(resposta.headers.location, url), redirecionamentos + 1).then(resolve, reject);
      }
      if (status !== 200) {
        resposta.resume();
        return reject(new FotoIndisponivel(`O site da foto respondeu ${status}. Tente outro link (o da imagem em si, terminado em .jpg, .png, .webp…).`));
      }
      const tipo = String(resposta.headers['content-type'] ?? '');
      if (tipo && !tipo.startsWith('image/') && !tipo.startsWith('application/octet-stream')) {
        resposta.resume();
        return reject(new FotoIndisponivel('Esse link é de uma página, não de uma imagem. Use o endereço da imagem em si (botão direito › Copiar endereço da imagem).'));
      }
      if (Number(resposta.headers['content-length'] ?? 0) > MAX_UPLOAD_BYTES) {
        resposta.destroy();
        return reject(new FotoIndisponivel('A imagem é muito grande. O limite é 10 MB.'));
      }
      const partes: Buffer[] = [];
      let total = 0;
      resposta.on('data', (parte: Buffer) => {
        total += parte.length;
        if (total > MAX_UPLOAD_BYTES) {
          resposta.destroy();
          reject(new FotoIndisponivel('A imagem é muito grande. O limite é 10 MB.'));
        } else partes.push(parte);
      });
      resposta.on('end', () => resolve(Buffer.concat(partes)));
      resposta.on('error', reject);
    });
    pedido.on('timeout', () => pedido.destroy(new FotoIndisponivel('O site da foto demorou demais para responder.')));
    pedido.on('error', (erro) => reject(erro instanceof FotoIndisponivel ? erro : new FotoIndisponivel(`Não foi possível baixar a foto: ${erro.message}`)));
  });
}

// Downloads and saves; returns the site's own address (/api/uploads/<hex>.webp).
export async function copiarFotoDaInternet(endereco: string): Promise<string> {
  let url: URL;
  try {
    url = new URL(endereco);
  } catch {
    throw new FotoIndisponivel('Link de foto inválido.');
  }
  const conteudo = await baixar(url);
  try {
    return await salvarImagem(conteudo, LADO_PRESENTE);
  } catch (error) {
    if (error instanceof ImagemInvalida) throw new FotoIndisponivel('O link não trouxe uma imagem que dê para usar (JPG, PNG, WebP, HEIC ou AVIF).');
    throw error;
  }
}
