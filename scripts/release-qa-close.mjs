import { pathToFileURL } from 'node:url';
import { closeQaIssue, readCloseInputs } from './release-qa/close.mjs';
import { GitHubApi } from './release-qa/runtime.mjs';

export function main(env = process.env, log = line => process.stdout.write(`${line}\n`)) {
    let inputs;
    try {
        inputs = readCloseInputs(env);
    } catch (error) {
        return Promise.reject(error);
    }
    return closeQaIssue({ api: new GitHubApi(env.GITHUB_TOKEN), inputs, log });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    main().catch(error => {
        process.stderr.write(
            `::error::${error instanceof Error ? error.message : 'Closing the QA Issue failed.'}\n`,
        );
        process.exitCode = 1;
    });
}
