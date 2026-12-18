type NpmRun = (args: string[], cwd: string) => Promise<unknown>;
type Step = {
    label: string;
    args: string[];
    staged: boolean;
};
type Need = {
    folder: string;
    def?: string;
    dryrun?: boolean;
    install?: boolean;
    target?: string[];
    feature?: string[];
    node?: string;
    floor?: number;
    npm?: () => boolean;
};
declare function floorOf(range: string | undefined): number | undefined;
declare function defProblem(def: string, fs?: any): string | undefined;
declare function prerequisites(need: Need, fs?: any): string[];
declare function advice(need: Need): string[];
type Installed = {
    kinds: string[];
    pins: Record<string, string | undefined>;
};
declare function pinsOf(folder: string, fs?: any): Record<string, string | undefined>;
declare function installedItems(folder: string, fs?: any): Installed;
declare function refreshNote(folder: string, before: Installed, pins: Record<string, string | undefined>, install: boolean): string | undefined;
declare function steps(install: boolean, target: string[], feature: string[]): Step[];
declare function finish(folder: string, fresh: boolean, todo: Step[], npm: NpmRun): Promise<void>;
export type { Installed, Need, NpmRun, Step, };
export { advice, defProblem, finish, floorOf, installedItems, pinsOf, prerequisites, refreshNote, steps, };
