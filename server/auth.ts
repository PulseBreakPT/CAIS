import {createHash, randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((done,fail) => scrypt(password,salt,64,{N:16384,r:8,p:1},(e,key) => e ? fail(e) : done(key)));
export const token = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const digest = (text: string) => createHash('sha256').update(text).digest('hex');
export async function hash(password: string) { const salt = randomBytes(16); return salt.toString('hex') + ':' + (await derive(password,salt)).toString('hex'); }
export async function verify(password: string, stored: string) {
  const [salt,key] = stored.split(':'), want = Buffer.from(key,'hex'), got = await derive(password,Buffer.from(salt,'hex'));
  return want.length === got.length && timingSafeEqual(want,got);
}
// Custa o mesmo tempo quando o email não existe, para não o denunciar.
export const NOBODY = '00'.repeat(16) + ':' + '00'.repeat(64);
// Travão a tentativas seguidas, por chave (email ou endereço).
export function limiter(max: number, ms: number) {
  const seen = new Map<string,number[]>();
  return (key: string) => {
    const now = Date.now(), list = (seen.get(key) ?? []).filter(t => now - t < ms);
    list.push(now); seen.set(key,list);
    if (seen.size > 5000) for (const [k,v] of seen) if (now - v.at(-1)! > ms) seen.delete(k);
    return list.length <= max;
  };
}
