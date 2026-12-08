export interface IridicKernelModule {
  memory: WebAssembly.Memory;
  _iridic_init(maxNodes: number, requestedBackend: number, viewportW: number, viewportH: number): number;
  _iridic_set_backend(backendMode: number): void;
  _iridic_set_viewport(w: number, h: number): void;
  _iridic_get_memory_map(): number;
  _iridic_spawn_node(
    parentId: number,
    anchorFlags: number,
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number,
    blur: number,
    rgba: number,
    flags: number
  ): number;
  _iridic_set_node_target(id: number, tx: number, ty: number): void;
  _iridic_set_node_layout(id: number, anchorFlags: number, offX: number, offY: number, flexGap: number): void;
  _iridic_solve_layout(): void;
  _iridic_hit_test(px: number, py: number): number;
  _iridic_compact_visible(): number;
  _iridic_tick(dt: number): void;
  _iridic_get_active_count(): number;
  _iridic_get_visible_count(): number;
  _iridic_get_arena_bytes_used(): number;
}

declare function createIridicKernel(
  moduleArg?: Record<string, unknown>
): Promise<IridicKernelModule>;

export default createIridicKernel;