export interface Keys {
  index: Buffer;
  content: Buffer;
  cookies: Buffer;
}
export function keys(hex: string): Keys;
export function rowKey(k: Keys, path: string): string;
export function pack(k: Keys, text: string, where: string): string;
export function unpack(k: Keys, packed: string, where: string): string;
export function ownerOf(path: string): string;
export function docRow(k: Keys, path: string, content: string): { key: string; owner: string; body: string };
export function lineId(path: string, line: string): string;
export function lineRow(k: Keys, path: string, line: string, id?: string): { key: string; owner: string; kind: string; k: string; body: string };
export function supabase(url: string, secret: string): {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  get(path: string): Promise<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc(fn: string, args: object): Promise<any>;
};
