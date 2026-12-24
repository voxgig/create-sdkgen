type KeyMerge = {
    content: string;
    conflicts: string[];
};
declare function carryKeys(incoming: string, local: string | null): string;
declare function mergeKeys(incoming: string, base: string, local: string): KeyMerge | undefined;
export type { KeyMerge, };
export { carryKeys, mergeKeys, };
