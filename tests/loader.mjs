// Resolve 'three' para o stub local nos testes em Node.

const stub = new URL('./three-stub.mjs', import.meta.url).href; // funciona no Windows e no Linux
export async function resolve(specifier, context, next) {
  if (specifier === 'three') return { url: stub, shortCircuit: true };
  return next(specifier, context);
}
