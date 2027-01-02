const tty = process.stdout.isTTY;
const c = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : s);
export const dim = c(2);
export const bold = c(1);
export const green = c(32);
export const yellow = c(33);
export const red = c(31);
export const cyan = c(36);

export const log = (step, msg) => console.log(`${cyan(`[${step}]`)} ${msg}`);
export const warn = (step, msg) => console.warn(`${yellow(`[${step}]`)} ${msg}`);
export const fail = (step, msg) => console.error(`${red(`[${step}]`)} ${msg}`);

export class StepError extends Error {}
