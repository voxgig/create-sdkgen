type Ask = {
    question: (text: string) => Promise<string>;
    say: (text: string) => void;
};
type TerminalAsk = Ask & {
    close: () => void;
};
declare const NAME_REQUIRED = "The first argument must be the project name.";
declare const NAME_USAGE: string;
declare function nameProblem(name: string): string | undefined;
declare function interactive(stdin?: any, stdout?: any): boolean;
declare function terminalAsk(input?: any, output?: any): TerminalAsk;
declare function askName(ask: Ask): Promise<string>;
export type { Ask, TerminalAsk, };
export { NAME_REQUIRED, NAME_USAGE, askName, interactive, nameProblem, terminalAsk, };
