import { useEffect, useRef } from 'react';
import type { Recado } from './types';

// What the assistant (in the shell) does in other parts of the page. Each microfrontend has its own copy of
// this module, so they talk through window events, as with the open invite (convite.ts).
const PRESENTES = 'nv:adicionar-presentes';
const RECADO = 'nv:recado-publicado';

export type ItemPedido = { id: string; quantidade: number };
type PedidoDePresentes = { itens: ItemPedido[]; adicionados: number | null };

// Puts gifts in the cart, which belongs to the gift list. Returns how many units went in: 0 when they were
// already there up to the limit, null when the list isn't on the page or isn't taking gifts.
export function pedirPresentesNoCarrinho(itens: ItemPedido[]): number | null {
  const detail: PedidoDePresentes = { itens, adicionados: null };
  window.dispatchEvent(new CustomEvent(PRESENTES, { detail })); // handled before it returns
  return detail.adicionados;
}

export function useAoPedirPresentes(adicionar: (itens: ItemPedido[]) => number | null) {
  const atual = useRef(adicionar);
  useEffect(() => {
    atual.current = adicionar;
  });
  useEffect(() => {
    const ouvir = (e: Event) => {
      const { detail } = e as CustomEvent<PedidoDePresentes>;
      detail.adicionados = atual.current(detail.itens);
    };
    window.addEventListener(PRESENTES, ouvir);
    return () => window.removeEventListener(PRESENTES, ouvir);
  }, []);
}

// A message published outside the wall's own form: the wall shows it right away.
export const avisarRecado = (recado: Recado) => window.dispatchEvent(new CustomEvent(RECADO, { detail: recado }));

export function useAoPublicarRecado(mostrar: (recado: Recado) => void) {
  const atual = useRef(mostrar);
  useEffect(() => {
    atual.current = mostrar;
  });
  useEffect(() => {
    const ouvir = (e: Event) => atual.current((e as CustomEvent<Recado>).detail);
    window.addEventListener(RECADO, ouvir);
    return () => window.removeEventListener(RECADO, ouvir);
  }, []);
}
