import { casamento, locais, nomesDoConvite } from '@nv/shared';
import { api, ApiError } from '@nv/shared/api';
import type { ConvidadoAdmin } from '@nv/shared/types';

export const SESSION_EXPIRED_EVENT = 'nv:sessao-expirada';

// Same as `api`, but a 401 sends the couple back to the login screen.
export async function adminApi<T>(...args: Parameters<typeof api>): Promise<T> {
  try {
    return await api<T>(...args);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    throw error;
  }
}

export const inviteLink = (codigo: string) => `${location.origin}/#convite=${codigo}`;

// The invite as a WhatsApp message, greeting the family's people by name, in WhatsApp's own formatting
// (*bold*, _italic_), without emojis: they arrive broken in some WhatsApp versions. With the family's number it opens that conversation directly; without it,
// WhatsApp asks who to send it to. It never mentions the reception: the invite link shows it only to
// those invited.
export function whatsappLink(c: Pick<ConvidadoAdmin, 'nome' | 'codigo' | 'integrantes' | 'telefone'>) {
  const voces = c.integrantes.length > 1;
  const { cerimonia } = locais;
  const texto = [
    `Olá, ${nomesDoConvite(c)}!`,
    '',
    `Com muita alegria, ${voces ? 'convidamos vocês' : 'convidamos você'} para o nosso casamento!`,
    '',
    `*Quando:* ${casamento.diaSemana}, ${casamento.dataExtenso}, às ${cerimonia.horario}`,
    `*Onde:* ${cerimonia.nome}, ${cerimonia.linhas.slice(1).join(', ').replace(' · São Paulo', ' - SP').replace(/ · /g, ', ')}`,
    '',
    `${voces ? 'O convite de vocês' : 'O seu convite'} está esperando aqui, com todos os detalhes:`,
    inviteLink(c.codigo),
    '',
    `Por lá dá para confirmar a presença${voces ? ' de cada um' : ''} até *${casamento.rsvpAte}*. Se pedir, o código é *${c.codigo}*.`,
    '',
    `Vai ser muito especial ter ${voces ? 'vocês' : 'você'} com a gente nesse dia!`,
    '',
    `Com carinho,`,
    `_${casamento.noiva} & ${casamento.noivo}_`,
  ].join('\n');
  // api.whatsapp.com instead of wa.me: wa.me's redirect mangles some characters on the way.
  const telefone = c.telefone ? `phone=${c.telefone}&` : '';
  return `https://api.whatsapp.com/send?${telefone}text=${encodeURIComponent(texto)}`;
}

// "5511987654321" → "(11) 98765-4321"; other countries keep the + and the digits.
export function formatarTelefone(telefone: string): string {
  const m = telefone.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : `+${telefone}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}

// Uploads a gift photo (multipart) and returns its URL. The API re-encodes it.
// tipo 'galeria' keeps a larger image (gallery photos open full screen).
export async function enviarFoto(arquivo: File, tipo: 'presente' | 'galeria' = 'presente'): Promise<string> {
  const form = new FormData();
  form.append('foto', arquivo);
  let res: Response;
  try {
    res = await fetch(`/api/admin/uploads?tipo=${tipo}`, { method: 'POST', body: form, credentials: 'same-origin' });
  } catch {
    throw new Error('Sem conexão com o servidor. Tente novamente.');
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  if (!res.ok) throw new Error(data?.erro ?? 'Não foi possível enviar a foto.');
  return data.url as string;
}
