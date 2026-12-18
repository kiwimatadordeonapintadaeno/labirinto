// Resolve 'three' para o stub local nos testes em Node.
import { pathToFileURL } from 'node:url';
const stub = pathToFileURL(new URL('./three-stub.mjs', import.meta.url).pathname).href;
export async function resolve(specifier, context, next) {
  if (specifier === 'three') return { url: stub, shortCircuit: true };
  return next(specifier, context);
}
