import { useState } from 'react';
import qrcode from 'qrcode-generator';
import { casamento, locais, paletaTraje } from '@nv/shared';
import type { ConvidadoAdmin } from '@nv/shared/types';
import { inviteLink } from './adminApi';
import { imprimirFolhaQr } from './QrConvite';
import { Modal } from './Modal';

// Printed stationery generated from the guest list: the invitation (A5, one per invite, with that
// invite's QR code) and the envelope front (family name). Each opens a print window; "Salvar como PDF"
// in the print dialog gives the file for the print shop. Same look as the site (branches, cream/rose,
// Pinyon Script) and as design/impressos/convites.html.

type Tipo = 'convites' | 'envelopes' | 'qr';
type Grupo = 'todos' | 'recepcao' | 'cerimonia';

const GRUPOS: Array<[Grupo, string, (c: ConvidadoAdmin) => boolean]> = [
  ['todos', 'Todos', () => true],
  ['recepcao', 'Cerimônia e recepção', (c) => c.recepcao],
  ['cerimonia', 'Só cerimônia', (c) => !c.recepcao],
];
type Envelope = keyof typeof ENVELOPES;

// Envelope sizes in mm (landscape). 16 × 22 cm is the usual one for a 15 × 21 cm invitation.
const ENVELOPES = {
  '22x16': { nome: '22 × 16 cm (convite 15 × 21)', largura: 220, altura: 160 },
  c5: { nome: 'C5 · 22,9 × 16,2 cm', largura: 229, altura: 162 },
  '25x18': { nome: '25 × 18 cm', largura: 250, altura: 180 },
} as const;

const escapar = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const FONTES =
  'https://fonts.googleapis.com/css2?family=Libre+Caslon+Text:ital,wght@0,400;1,400&family=Jost:wght@400;500&family=Pinyon+Script&display=swap';

// Same drawings as the site (packages/shared/src/ornaments.tsx).
const SIMBOLOS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <symbol id="ramo" viewBox="0 0 200 200">
    <g fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round">
      <path d="M10 190C40 140 70 100 120 70S180 20 195 8"/>
      <path d="M41 143c-14-4-24-14-26-28 14 2 24 12 26 28z"/><path d="M41 143c4-14 14-24 28-26-2 14-12 24-28 26z"/>
      <path d="M76 103c-13-4-22-13-24-26 13 2 22 11 24 26z"/><path d="M76 103c4-13 13-22 26-24-2 13-11 22-26 24z"/>
      <path d="M120 70c-11-5-18-14-19-26 12 3 19 12 19 26z"/><path d="M120 70c5-11 14-18 26-19-3 12-12 19-26 19z"/>
      <path d="M158 43c-9-5-14-13-14-23 10 3 15 12 14 23z"/><path d="M158 43c5-9 13-14 23-14-3 10-12 15-23 14z"/>
      <path d="M22 168c-8 2-15 0-20-6M180 23c3-6 3-12 0-17"/>
    </g>
    <g fill="currentColor">
      <circle cx="58" cy="132" r="2.4"/><circle cx="64" cy="138" r="1.8"/><circle cx="100" cy="96" r="2.2"/>
      <circle cx="140" cy="62" r="2"/><circle cx="146" cy="67" r="1.5"/>
    </g>
  </symbol>
  <symbol id="ornamento" viewBox="0 0 220 24">
    <g fill="none" stroke="currentColor" stroke-width="1">
      <path d="M0 12h82M138 12h82"/>
      <path d="M110 12c-5-6-12-8-20-6 5 5 12 7 20 6z"/><path d="M110 12c5-6 12-8 20-6-5 5-12 7-20 6z"/>
      <path d="M110 12c-4 4-9 6-15 5M110 12c4 4 9 6 15 5"/>
    </g>
    <path d="M110 15.5s-3.6-2.3-3.6-4.8a1.9 1.9 0 0 1 3.6-.9 1.9 1.9 0 0 1 3.6.9c0 2.5-3.6 4.8-3.6 4.8z" fill="currentColor"/>
    <circle cx="78" cy="12" r="1.2" fill="currentColor"/><circle cx="142" cy="12" r="1.2" fill="currentColor"/>
  </symbol>
</svg>`;

const CORES = `
  --cream: #fbf8f3; --rose: #c58a83; --rose-deep: #8f544e; --taupe: #a88f7e;
  --text: #6b5e52; --ink: #43382f; --branch: #d1aaa0; --ornament: #c9ad9c;`;

// The watercolour background, drawn in vector so the PDF has no raster parts: Chrome rasterizes
// see-through CSS gradients at screen resolution (~80 dpi on paper), which blurs on a press like the
// Konica Minolta bizhub. Opaque gradients (tint → white) multiplied over the cream stay vector shadings.
// Each blob is [x %, y %, radius-x % of width, radius-y % of height, tint]; the tints are the site's
// rgba washes (rose / sand at 50–55 %) pre-mixed for multiply over the cream.
const MANCHAS: Array<[number, number, number, number, string]> = [
  [16, 14, 40, 24, '#f7e4e2'],
  [86, 88, 38, 22, '#f7e6e4'],
  [84, 10, 34, 20, '#f1efe0'],
  [16, 90, 32, 18, '#f2eee3'],
];

function aquarela(W: number, H: number, espelhar = false) {
  const id = `aq-${W}x${H}${espelhar ? 'e' : ''}`.replace(/\./g, '_');
  const defs = MANCHAS.map(([x, y, rx, ry, cor], i) => {
    const cx = ((espelhar ? 100 - x : x) / 100) * W;
    const cy = (y / 100) * H;
    return `<radialGradient id="${id}-${i}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(${cx} ${cy}) scale(${(rx / 100) * W} ${(ry / 100) * H})"><stop offset="0" stop-color="${cor}"/><stop offset=".7" stop-color="#fff"/></radialGradient>`;
  }).join('');
  const manchas = MANCHAS.map((_, i) => `<rect width="${W}" height="${H}" fill="url(#${id}-${i})" style="mix-blend-mode:multiply"/>`).join('');
  return `<svg class="aquarela" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs>${defs}</defs><rect width="${W}" height="${H}" fill="#fbf8f3"/>${manchas}</svg>`;
}

// QR as one vector path (sharp at any print size), with a 2-module quiet zone.
function qrSvgPath(texto: string, classe: string) {
  const qr = qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg class="${classe}" viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" aria-hidden="true"><path fill="#43382f" d="${d}"/></svg>`;
}

// Crop marks around a trim area of w × h mm placed with `m` mm of margin on the page.
function marcasDeCorte(w: number, h: number, m: number) {
  const W = w + 2 * m;
  const H = h + 2 * m;
  const L = 7; // mark length, kept outside the bleed
  const d = [
    `M0 ${m}h${L}M${W - L} ${m}h${L}M0 ${H - m}h${L}M${W - L} ${H - m}h${L}`,
    `M${m} 0v${L}M${W - m} 0v${L}M${m} ${H - L}v${L}M${W - m} ${H - L}v${L}`,
  ].join('');
  return `<svg class="corte" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}" stroke="#000" stroke-width=".15" fill="none"/></svg>`;
}

function abrirJanela(titulo: string, css: string, corpo: string) {
  const janela = window.open('', '_blank');
  if (!janela) {
    alert('O navegador bloqueou a janela de impressão. Permita pop-ups para este site e tente de novo.');
    return;
  }
  janela.document.write(`<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>${escapar(titulo)} · ${casamento.noiva} & ${casamento.noivo}</title>
<link rel="stylesheet" href="${FONTES}">
<style>
  :root {${CORES} }
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .folha { break-after: page; break-inside: avoid; position: relative; overflow: hidden; display: grid; place-items: center; background: #fff; }
  .folha:last-child { break-after: auto; }
  .corte { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .fundo { position: absolute; inset: 0; overflow: hidden; }
  .aquarela { position: absolute; inset: 0; width: 100%; height: 100%; }
  .ramo { position: absolute; color: #dab9b1; } /* = --branch at 80 % over the cream, without transparency */
  .ramo--se { top: 0; left: 0; transform: rotate(180deg) scaleX(-1); }
  .ramo--id { bottom: 0; right: 0; }
  @media screen {
    body { background: #e9e2d8; padding: 24px 0; }
    .folha { margin: 0 auto 24px; box-shadow: 0 2px 14px rgba(67, 56, 47, .18); }
  }
  ${css}
</style></head>
<body>
${SIMBOLOS}
${corpo}
<script>
  // Print only after the web fonts are in, so the script lettering does not fall back.
  window.onload = () => (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(() => window.print(), 300));
</script>
</body></html>`);
  janela.document.close();
}

// ---------- Invitation (A5 portrait) ----------

export function imprimirConvites(convidados: ConvidadoAdmin[], { grafica }: { grafica: boolean }) {
  const W = 148;
  const H = 210;
  const sangria = grafica ? 3 : 0;
  const margem = grafica ? 13 : 0; // bleed + 10 mm for the crop marks
  const pagW = W + 2 * margem;
  const pagH = H + 2 * margem;
  const { cerimonia } = locais;
  const [, ...endereco] = cerimonia.linhas;
  const [dia, mes, ano] = casamento.dataCurta.split(' · ');
  const mesNome = new Date(2000, Number(mes) - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });

  const css = `
  @page { size: ${pagW}mm ${pagH}mm; margin: 0; }
  .folha { width: ${pagW}mm; height: ${pagH}mm; }
  .convite { position: relative; width: ${W + 2 * sangria}mm; height: ${H + 2 * sangria}mm; }
  .ramo--se { width: 30%; }
  .ramo--id { width: 20%; }
  .convite--verso .ramo--se { left: auto; right: 0; width: 20%; transform: rotate(180deg); }
  .convite--verso .ramo--id { right: auto; left: 0; width: 15%; transform: scaleX(-1); }
  .miolo { position: absolute; inset: ${sangria + 16}mm ${sangria + 14}mm ${sangria + 16}mm; display: flex; flex-direction: column; align-items: center; text-align: center; z-index: 2; }
  .convite--frente .miolo { justify-content: center; }

  /* Front */
  .kicker { font-family: 'Jost', sans-serif; font-size: 7.5pt; letter-spacing: 1.8pt; text-transform: uppercase; color: var(--taupe); line-height: 1.7; margin: 0 0 5mm; }
  .noivos { font-family: 'Pinyon Script', cursive; font-weight: 400; font-size: 54pt; line-height: .9; color: var(--ink); margin: 0; display: flex; flex-direction: column; align-items: center; }
  .noivos .amp { font-size: .58em; line-height: .9; color: var(--rose); margin: 0 0 .5mm; }
  .texto { font-family: 'Libre Caslon Text', serif; font-size: 10pt; line-height: 1.55; color: var(--text); margin: 6mm 0 0; }
  .familia { font-family: 'Pinyon Script', cursive; font-size: 27pt; line-height: 1.1; color: var(--rose-deep); margin: 1.5mm 0; text-wrap: balance; }
  .ornamento { width: 36mm; height: 4.5mm; color: var(--ornament); margin: 5mm 0 3mm; flex-shrink: 0; }
  /* Which events the invite covers, between two hairlines; the reception ones get the rose fill. */
  .evento { display: flex; align-items: center; gap: 3mm; width: 100%; margin: 0 0 5mm; font-family: 'Jost', sans-serif; font-size: 7pt; letter-spacing: 2pt; text-transform: uppercase; color: var(--rose-deep); }
  .evento::before, .evento::after { content: ''; flex: 1; border-top: .25mm solid rgba(197, 138, 131, .5); }
  .evento span { padding: 1.2mm 3.2mm; border: .25mm solid rgba(197, 138, 131, .6); border-radius: 10mm; }
  .evento--recepcao span { background: rgba(236, 200, 193, .45); }
  .quando { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 4mm; width: 100%; }
  .quando span { font-family: 'Jost', sans-serif; font-size: 8pt; letter-spacing: 2pt; text-transform: uppercase; color: var(--rose-deep); padding: 1.6mm 0; border-top: .25mm solid rgba(197, 138, 131, .5); border-bottom: .25mm solid rgba(197, 138, 131, .5); }
  .quando .dia { font-family: 'Libre Caslon Text', serif; font-size: 24pt; letter-spacing: 0; color: var(--ink); border: 0; padding: 0; line-height: 1; }
  .quando .dia small { display: block; font-family: 'Jost', sans-serif; font-size: 7.5pt; letter-spacing: 2pt; text-transform: uppercase; color: var(--taupe); margin-top: 1.2mm; }

  /* Back */
  .detalhes { flex: 1; display: flex; flex-direction: column; justify-content: center; align-items: center; padding-bottom: 4mm; }
  .bloco { margin: 0 0 6mm; }
  .bloco__titulo { font-family: 'Pinyon Script', cursive; font-weight: 400; font-size: 22pt; line-height: 1; color: var(--ink); margin: 0 0 1.6mm; }
  .bloco__quando { font-family: 'Jost', sans-serif; font-size: 7pt; letter-spacing: 1.8pt; text-transform: uppercase; color: var(--rose-deep); margin: 0 0 1.6mm; }
  .bloco__texto { font-family: 'Libre Caslon Text', serif; font-size: 9pt; line-height: 1.55; color: var(--text); margin: 0; }
  .bloco__texto strong { font-weight: 400; font-style: italic; color: var(--ink); font-size: 10pt; }
  .bloco__nota { font-family: 'Libre Caslon Text', serif; font-style: italic; font-size: 8pt; line-height: 1.5; color: var(--taupe); margin: 1.4mm 0 0; }
  /* The guests' palette, as on the site: small circles with a cream ring. */
  .paleta { display: flex; justify-content: center; gap: 2.6mm; margin: 2.6mm 0 0; }
  .paleta i { width: 6.5mm; height: 6.5mm; border-radius: 50%; border: .25mm solid; box-shadow: 0 0 0 .7mm var(--cream), 0 0 0 .95mm rgba(197, 138, 131, .45); }
  .ornamento--verso { margin: 0; }
  .rsvp { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 5mm; width: 100%; padding: 4mm 4.5mm; border: .25mm solid rgba(197, 138, 131, .45); border-radius: 3mm; background: rgba(255, 255, 255, .55); text-align: left; }
  .rsvp__titulo { font-family: 'Pinyon Script', cursive; font-size: 18pt; line-height: 1; color: var(--ink); margin: 0 0 1.6mm; }
  .rsvp__texto { font-family: 'Libre Caslon Text', serif; font-size: 8pt; line-height: 1.5; color: var(--text); margin: 0; }
  .rsvp__texto strong { font-weight: 400; color: var(--rose-deep); }
  .rsvp__meta { font-family: 'Jost', sans-serif; font-size: 6.5pt; letter-spacing: 1.2pt; text-transform: uppercase; color: var(--taupe); margin: 2mm 0 0; line-height: 1.6; }
  .qr { width: 32mm; height: 32mm; display: block; background: #fff; border-radius: 1mm; }
  .site { font-family: 'Jost', sans-serif; font-size: 6.5pt; letter-spacing: 1.6pt; text-transform: uppercase; color: var(--taupe); margin: 3.5mm 0 0; }`;

  const corte = grafica ? marcasDeCorte(W, H, margem) : '';
  // The back mirrors the front's watercolour and branches, so the sheet reads as one piece.
  const fundo = (espelhar: boolean) => `<div class="fundo">
    ${aquarela(W + 2 * sangria, H + 2 * sangria, espelhar)}
    <svg class="ramo ramo--se" viewBox="0 0 200 200"><use href="#ramo"/></svg>
    <svg class="ramo ramo--id" viewBox="0 0 200 200"><use href="#ramo"/></svg>
  </div>`;
  const dataExtensa = `${casamento.diaSemana}, ${casamento.dataExtenso} · ${cerimonia.horario}`;

  // Two pages per invitation, front then back, so the print shop (or a duplex printer, flipping on the
  // long edge) puts them on the two sides of the same sheet. Both faces are centred on the page, so the
  // crop marks line up front and back.
  const paginas = convidados
    .map((c) => {
      const pessoas = c.limiteAcompanhantes + 1;
      const frente = `
<div class="folha"><div class="convite convite--frente">
  ${fundo(false)}
  <div class="miolo">
    <p class="kicker">Com a bênção de Deus<br>e de nossas famílias</p>
    <h1 class="noivos"><span>${casamento.noiva}</span><span class="amp">&amp;</span><span>${casamento.noivo}</span></h1>
    <p class="texto">convidam com alegria</p>
    <p class="familia">${escapar(c.nome)}</p>
    <p class="texto" style="margin-top:0">${c.recepcao ? 'para a cerimônia religiosa e a recepção<br>do seu casamento' : 'para a cerimônia religiosa do seu casamento'}</p>
    <svg class="ornamento" viewBox="0 0 220 24"><use href="#ornamento"/></svg>
    <p class="evento${c.recepcao ? ' evento--recepcao' : ''}"><span>${c.recepcao ? 'Cerimônia e recepção' : 'Cerimônia religiosa'}</span></p>
    <div class="quando">
      <span>${casamento.diaSemana}</span>
      <span class="dia">${dia}<small>${mesNome} · ${ano}</small></span>
      <span>${cerimonia.horario}</span>
    </div>
  </div>
</div>${corte}</div>`;
      const verso = `
<div class="folha"><div class="convite convite--verso">
  ${fundo(true)}
  <div class="miolo">
    <div class="detalhes">
    <div class="bloco">
      <p class="bloco__titulo">Cerimônia</p>
      <p class="bloco__quando">${escapar(dataExtensa)}</p>
      <p class="bloco__texto"><strong>${escapar(cerimonia.nome)}</strong><br>${endereco.map(escapar).join('<br>')}</p>
    </div>
    ${
      c.recepcao
        ? `<div class="bloco">
      <p class="bloco__titulo">Recepção</p>
      <p class="bloco__quando">Logo após a cerimônia</p>
      <p class="bloco__texto">O endereço está no seu convite online,<br>que se abre pelo código abaixo.</p>
    </div>`
        : ''
    }
    <div class="bloco">
      <p class="bloco__titulo">Traje</p>
      <p class="bloco__texto">Esporte fino</p>
      <div class="paleta">${paletaTraje.map(([cor, borda]) => `<i style="background:${cor};border-color:${borda}"></i>`).join('')}</div>
      <p class="bloco__nota">Tons suaves e terrosos combinam com a celebração.<br>Pedimos que reservem o branco e o off-white para a noiva.</p>
    </div>
    <svg class="ornamento ornamento--verso" viewBox="0 0 220 24"><use href="#ornamento"/></svg>
    </div>
    <div class="rsvp">
      <div>
        <p class="rsvp__titulo">Confirme sua presença</p>
        <p class="rsvp__texto">Aponte a câmera do celular para o código até <strong>${escapar(casamento.rsvpAte).replace(/ /g, '&nbsp;')}</strong>.</p>
        <p class="rsvp__meta">${pessoas === 1 ? 'Convite individual' : `Convite para ${pessoas} pessoas`} · ${escapar(c.codigo)}</p>
      </div>
      ${qrSvgPath(inviteLink(c.codigo), 'qr')}
    </div>
    <p class="site">${escapar(location.host)}</p>
  </div>
</div>${corte}</div>`;
      return frente + verso;
    })
    .join('');

  abrirJanela(`Convites (${convidados.length})`, css, paginas);
}

// ---------- Envelope front (landscape) ----------

export function imprimirEnvelopes(convidados: ConvidadoAdmin[], { tamanho }: { tamanho: Envelope }) {
  const { largura: W, altura: H } = ENVELOPES[tamanho];
  const css = `
  @page { size: ${W}mm ${H}mm; margin: 0; }
  .folha { width: ${W}mm; height: ${H}mm; }
  .envelope { position: relative; width: 100%; height: 100%; }
  .ramo--se { width: 17%; }
  .ramo--id { width: 17%; }
  .frente { position: absolute; inset: 16mm 24mm; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; z-index: 2; }
  .para { font-family: 'Jost', sans-serif; font-size: 8pt; letter-spacing: 2.4pt; text-transform: uppercase; color: var(--taupe); margin: 0 0 3mm; }
  .nome { font-family: 'Pinyon Script', cursive; font-weight: 400; font-size: 34pt; line-height: 1.1; color: var(--ink); margin: 0; text-wrap: balance; max-width: 100%; }
  .ornamento { width: 40mm; height: 5mm; color: var(--ornament); margin: 5mm 0 0; }
  .remetente { position: absolute; left: 0; right: 0; bottom: 10mm; text-align: center; z-index: 2; }
  .remetente__nomes { font-family: 'Pinyon Script', cursive; font-size: 15pt; color: var(--rose-deep); margin: 0; line-height: 1; }
  .remetente__data { font-family: 'Jost', sans-serif; font-size: 6.5pt; letter-spacing: 2pt; color: var(--taupe); margin: 1.2mm 0 0; }`;

  const paginas = convidados
    .map(
      (c) => `
<div class="folha"><div class="envelope">
  <div class="fundo">
    ${aquarela(W, H)}
    <svg class="ramo ramo--se" viewBox="0 0 200 200"><use href="#ramo"/></svg>
    <svg class="ramo ramo--id" viewBox="0 0 200 200"><use href="#ramo"/></svg>
  </div>
  <div class="frente">
    <p class="para">Com carinho, para</p>
    <p class="nome">${escapar(c.nome)}</p>
    <svg class="ornamento" viewBox="0 0 220 24"><use href="#ornamento"/></svg>
  </div>
  <div class="remetente">
    <p class="remetente__nomes">${casamento.noiva} &amp; ${casamento.noivo}</p>
    <p class="remetente__data">${casamento.dataCurta}</p>
  </div>
</div></div>`,
    )
    .join('');

  abrirJanela(`Envelopes (${convidados.length})`, css, paginas);
}

// ---------- Choice dialog ----------

export function ImpressosModal({ convidados: todos, filtrado, onFechar }: { convidados: ConvidadoAdmin[]; filtrado: boolean; onFechar: () => void }) {
  const [tipo, setTipo] = useState<Tipo>('convites');
  const [grafica, setGrafica] = useState(true);
  const [tamanho, setTamanho] = useState<Envelope>('22x16');
  const [grupo, setGrupo] = useState<Grupo>('todos');
  const convidados = todos.filter(GRUPOS.find(([id]) => id === grupo)![2]);
  const n = convidados.length;

  const imprimir = () => {
    if (tipo === 'convites') imprimirConvites(convidados, { grafica });
    else if (tipo === 'envelopes') imprimirEnvelopes(convidados, { tamanho });
    else imprimirFolhaQr(convidados);
    onFechar();
  };

  const opcoes: Array<[Tipo, string, string]> = [
    ['convites', 'Convites (frente e verso)', 'Um convite A5 (14,8 × 21 cm) por família, em duas páginas: a frente com o convite e o verso com local, traje e o QR Code para confirmar presença.'],
    ['envelopes', 'Envelopes', 'A frente do envelope com o nome da família, para imprimir direto no envelope.'],
    ['qr', 'Folha de QR Codes', 'Só os QR Codes com nome e código, vários por folha A4.'],
  ];

  return (
    <Modal
      titulo="Imprimir"
      subtitulo={`${n} convite${n === 1 ? '' : 's'}${filtrado ? ' (os da busca e do filtro atuais)' : ''}. No diálogo de impressão, escolha “Salvar como PDF” para mandar à gráfica.`}
      onFechar={onFechar}
      rodape={
        <>
          <button type="button" className="nv-btn-ghost" onClick={onFechar}>
            Cancelar
          </button>
          <button type="button" className="nv-btn" onClick={imprimir} disabled={n === 0}>
            Abrir para imprimir
          </button>
        </>
      }
    >
      <label className="nv-label" htmlFor="impresso-grupo">
        Quais convites
      </label>
      <select id="impresso-grupo" className="nv-input painel-select" value={grupo} onChange={(e) => setGrupo(e.target.value as Grupo)}>
        {GRUPOS.map(([id, rotulo, filtro]) => (
          <option key={id} value={id}>
            {rotulo} · {todos.filter(filtro).length}
          </option>
        ))}
      </select>
      <p className="painel-hint">Os convites de cerimônia e recepção trazem a recepção no texto e uma faixa rosada; os só de cerimônia, não. Imprimir cada grupo à parte ajuda a não trocar na hora de envelopar.</p>

      <div className="painel-impressos" role="radiogroup" aria-label="O que imprimir">
        {opcoes.map(([id, titulo, descricao]) => (
          <label key={id} className={tipo === id ? 'painel-impresso is-active' : 'painel-impresso'}>
            <input type="radio" name="impresso" value={id} checked={tipo === id} onChange={() => setTipo(id)} />
            <span>
              <strong>{titulo}</strong>
              <small>{descricao}</small>
            </span>
          </label>
        ))}
      </div>

      {tipo === 'convites' && (
        <label className="painel-checkbox">
          <input type="checkbox" checked={grafica} onChange={(e) => setGrafica(e.target.checked)} />
          <span>
            Sangria e marcas de corte (para gráfica)
            <small>Deixa 3 mm de fundo além do corte e marca onde cortar. Desmarque para imprimir em casa, direto em papel A5, com “Frente e verso” virando na borda longa.</small>
          </span>
        </label>
      )}

      {tipo !== 'qr' && (
        <div className="painel-hint painel-impressos__grafica">
          <strong>Para a gráfica (Konica Minolta bizhub e similares):</strong> o PDF sai todo em vetor (textos, ramos, fundo e QR Code),
          então imprime na resolução máxima da máquina, sem perder nitidez. Ao salvar o PDF, use margens “Nenhuma”, escala 100% e
          “Gráficos de plano de fundo” ligado. Na impressora, “Tamanho real”{tipo === 'convites' ? ' e frente e verso virando na borda longa' : ''}.
        </div>
      )}

      {tipo === 'envelopes' && (
        <>
          <label className="nv-label" htmlFor="envelope-tamanho">
            Tamanho do envelope
          </label>
          <select id="envelope-tamanho" className="nv-input painel-select" value={tamanho} onChange={(e) => setTamanho(e.target.value as Envelope)}>
            {Object.entries(ENVELOPES).map(([id, e]) => (
              <option key={id} value={id}>
                {e.nome}
              </option>
            ))}
          </select>
          <p className="painel-hint">Na impressora, escolha o mesmo tamanho de papel e a orientação paisagem.</p>
        </>
      )}
    </Modal>
  );
}
