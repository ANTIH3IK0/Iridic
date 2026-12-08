declare module "../iridic_kernel.mjs" {
  const createIridicKernel: (
    moduleArg?: Record<string, unknown>
  ) => Promise<import("./iridic_types.js").IridicWasmExports>;
  export default createIridicKernel;
}