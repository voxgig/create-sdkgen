import { Pino } from '@voxgig/util';
import { TARGETS, forwardingError } from './args';
import { NAME_REQUIRED, NAME_USAGE, askName, interactive, nameProblem, terminalAsk } from './prompt';
import { DEFAULT_ORIGIN, askIdentity, declared, defaultRepo } from './identity';
import type { Identity, Publisher } from './identity';
import { advice, defProblem, floorOf, installedItems, pinsOf, prerequisites, refreshNote } from './finish';
import type { NpmRun } from './finish';
type FullCreateSdkGenOptions = {
    fs?: any;
    debug?: boolean | string;
    npm?: NpmRun;
    pino?: ReturnType<typeof Pino>;
};
type CreateSdkGenOptions = Partial<FullCreateSdkGenOptions>;
type GenerateSpec = {
    sdk_folder: string;
    name: string;
    def: string;
    root: string;
    project: string;
    debug?: string;
    dryrun?: boolean;
    target?: string[];
    feature?: string[];
    install?: boolean;
    force?: boolean;
    keep?: boolean;
    folder?: string;
    origin?: string;
    publisher?: Publisher;
    repo?: string;
    overlay?: string;
};
declare function CreateSdkGen(opts: FullCreateSdkGenOptions): {
    generate: (spec: GenerateSpec) => Promise<void>;
};
type Host = {
    platform: string;
    env: Record<string, string | undefined>;
    execPath: string;
    exists: (path: string) => boolean;
};
type NpmLaunch = {
    command: string;
    args: string[];
    shell?: boolean;
};
declare function npmLaunch(args: string[], host?: Host): NpmLaunch;
declare function npmEnv(host?: Host): Record<string, string | undefined>;
export type { CreateSdkGenOptions, NpmRun, Identity, Publisher, Host, NpmLaunch, };
export { CreateSdkGen, DEFAULT_ORIGIN, advice, askIdentity, declared, defProblem, defaultRepo, floorOf, installedItems, NAME_REQUIRED, NAME_USAGE, TARGETS, askName, forwardingError, interactive, nameProblem, npmEnv, npmLaunch, pinsOf, prerequisites, refreshNote, terminalAsk, };
