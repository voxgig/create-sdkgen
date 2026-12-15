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
declare function steps(install: boolean, target: string[], feature: string[]): Step[];
declare function finish(folder: string, fresh: boolean, todo: Step[], npm: NpmRun): Promise<void>;
export type { Need, NpmRun, Step, };
export { advice, defProblem, finish, floorOf, prerequisites, steps, };
