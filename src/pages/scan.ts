import {openScanner} from '../ui/scanner.js';
import {toast} from '../ui/dialogs';
export interface Result { ok: boolean; title: string; detail?: string; close?: boolean }
// A câmara abre por cima de tudo; os diálogos abertos mantêm-se.
export function readCode(title: string, onCode: (code: string) => Result | Promise<Result>, hint = 'Aponte para o código de barras.') {
  (openScanner as (o: object) => Promise<void>)({title,hint,onCode}).catch((e: Error) => toast(e.message));
}
