import type { Ask } from './prompt';
type Publisher = {
    name?: string;
    url?: string;
    security?: string;
};
type Identity = {
    origin?: string;
    publisher?: Publisher;
    repo?: string;
};
type Declared = Identity & {
    project: boolean;
    publisher: Publisher;
};
declare const DEFAULT_ORIGIN = "voxgig-sdk";
declare function defaultRepo(origin: string, name: string): string;
declare function identityProblem(id: Identity): string | undefined;
declare function normalOrigin(origin: string | undefined): string | undefined;
declare function declared(fs: any, folder: string): Declared;
declare function overlay(given: Identity, have: Declared): string;
declare function askIdentity(ask: Ask, name: string, given: Identity): Promise<Identity>;
export type { Declared, Identity, Publisher, };
export { DEFAULT_ORIGIN, askIdentity, declared, defaultRepo, identityProblem, normalOrigin, overlay, };
