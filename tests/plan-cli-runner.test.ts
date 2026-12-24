import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import {
    buildAllCliSetupGuides,
    buildCliInvocation,
    DEFAULT_CLI_PROFILES,
    detectCliTool,
    installCliTool,
    parseCliStreamLine,
    PlanCliProbeScheduler,
    PlanCliWorkflowHost,
    PlanRunController,
    planWorktreeBranchName,
    redactCliStatusesForPrivacy,
    validateCliOverridePath,
} from '../src/providers/plan-cli-runner';
import {
    buildPlanHandoffPrompt,
    createPlanScaffold,
    parsePlanMarkdown,
    resolvePlansDir,
    type PlanDocument,
} from '../src/providers/plan-orchestrator';

const tmpDirs: string[] = [];

function makeTmpDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-cli-test-'));
    tmpDirs.push(dir);
    return dir;
}

afterEach(() => {
    while (tmpDirs.length > 0) {
        const d = tmpDirs.pop()!;
        try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* ignore */ }
    }
});

function makePlan(overrides: Partial<PlanDocument> = {}): PlanDocument {
    return {
        id: '01-sample',
        filePath: '/repo/.agents/plans/01-sample.md',
        relPath: '.agents/plans/01-sample.md',
        title: 'Sample plan',
        status: 'todo',
        parentId: null,
        planner: 'claude-code',
        implementer: 'antigravity',
        reviewer: 'codex',
        round: 0,
        maxRounds: 2,
        dependsOn: [],
        linkedSessions: {},
        targetFiles: [],
        verifyCommands: [],
        goal: 'Do work',
        checklist: [],
        acceptanceCriteria: [],
        reviewNotes: [],
        doneCount: 0,
        totalCount: 0,
        openReviewCount: 0,
        blockingReviewCount: 0,
        isMaxRoundsReached: false,
        mtimeMs: 1,
        ...overrides,
    };
}

describe('plan-cli-runner scaffold (Phase 2)', () => {
    it('sanitizes worktree branch names', () => {
        expect(planWorktreeBranchName('01 My Feature / Test!')).toBe('plan/01-my-feature-test');
    });

    it('builds argv-only CLI invocations without shell strings', () => {
        const plan = makePlan();
        const claudeRev = buildCliInvocation(plan, 'review', 'Check diff', DEFAULT_CLI_PROFILES['claude-code'], '/repo');
        expect(claudeRev.command).toBe('claude');
        expect(claudeRev.args).toContain('plan');
        expect(claudeRev.displayCommand).toContain('<prompt:10 chars>');

        const codexRev = buildCliInvocation(plan, 'review', 'Check diff', DEFAULT_CLI_PROFILES.codex, '/repo');
        expect(codexRev.command).toBe('codex');
        expect(codexRev.args).toContain('read-only');

        const agyImpl = buildCliInvocation(plan, 'implement', 'Implement it', DEFAULT_CLI_PROFILES.antigravity, '/repo');
        expect(agyImpl.command).toBe('agy');
    });

    it('detects available and missing CLI tools via probeFn', async () => {
        const ok = await detectCliTool(
            DEFAULT_CLI_PROFILES.codex,
            async () => ({
                exitCode: 0,
                stdout: 'codex-cli 1.2.3\n',
                stderr: '',
            }),
            { platform: 'linux' },
        );
        expect(ok.available).toBe(true);
        expect(ok.version).toBe('codex-cli 1.2.3');
        expect(ok.source).toBe('path');

        const missing = await detectCliTool(
            DEFAULT_CLI_PROFILES['claude-code'],
            async () => ({
                exitCode: 1,
                stdout: '',
                stderr: 'ENOENT',
            }),
            { platform: 'linux' },
        );
        expect(missing.available).toBe(false);
        expect(missing.source).toBe('missing');
    });

    it('stays inert when disabled, enforces maxRounds, and supports AbortController cancel', async () => {
        const plan = makePlan({ round: 0, maxRounds: 2 });
        const spec = buildCliInvocation(plan, 'implement', 'go', DEFAULT_CLI_PROFILES.antigravity, '/repo');

        const disabledCtrl = new PlanRunController({ enabled: false });
        const s0 = await disabledCtrl.runStep(plan, spec);
        expect(s0.phase).toBe('idle');

        const maxedCtrl = new PlanRunController({ enabled: true, executor: async () => ({ exitCode: 0, stdout: 'ok', stderr: '' }) });
        const sMax = await maxedCtrl.runStep(makePlan({ round: 2, maxRounds: 2 }), { ...spec, mode: 'fix' });
        expect(sMax.phase).toBe('max_rounds_reached');

        let sawAbort = false;
        const cancelCtrl = new PlanRunController({
            enabled: true,
            executor: async (_sp, signal) => new Promise((resolve) => {
                signal.addEventListener('abort', () => {
                    sawAbort = true;
                    resolve({ exitCode: 130, stdout: '', stderr: 'aborted' });
                });
            }),
        });
        const runPromise = cancelCtrl.runStep(plan, spec);
        expect(cancelCtrl.cancel(plan.id)).toBe(true);
        const sCancel = await runPromise;
        expect(sawAbort).toBe(true);
        expect(sCancel.phase).toBe('cancelled');

        const okCtrl = new PlanRunController({
            enabled: true,
            executor: async () => ({ exitCode: 0, stdout: 'done', stderr: '' }),
        });
        const sDone = await okCtrl.runStep(plan, spec);
        expect(sDone.phase).toBe('awaiting_review');
    });

    it('gates background probes by plansDir, opt-in/visibility, 10m interval, and in-flight guard', async () => {
        let probeCalls = 0;
        let finishProbe!: () => void;
        const scheduler = new PlanCliProbeScheduler({
            intervalMs: 10 * 60_000,
            probeAll: () => {
                probeCalls += 1;
                return new Promise((resolve) => {
                    finishProbe = () => resolve([{
                        provider: 'codex',
                        available: true,
                        resolvedPath: 'codex',
                        version: '1.0.0',
                        source: 'path',
                    }]);
                });
            },
        });

        // No plans dir -> 0 probes even with opt-in or explicit refresh
        expect(scheduler.maybeProbe({ plansDirExists: false, cliRunnerEnabled: true, sectionVisible: true, explicitRefresh: true, nowMs: 1000 })).toBeNull();
        expect(probeCalls).toBe(0);

        // Plans dir exists, but not opted in / not visible / not explicit refresh -> 0 probes
        expect(scheduler.maybeProbe({ plansDirExists: true, cliRunnerEnabled: false, sectionVisible: false, explicitRefresh: false, nowMs: 1000 })).toBeNull();
        expect(probeCalls).toBe(0);

        // Two concurrent explicit refreshes -> only 1 probe launched (in-flight guard)
        const p1 = scheduler.maybeProbe({ plansDirExists: true, cliRunnerEnabled: false, sectionVisible: true, explicitRefresh: true, nowMs: 1000 });
        const p2 = scheduler.maybeProbe({ plansDirExists: true, cliRunnerEnabled: false, sectionVisible: true, explicitRefresh: true, nowMs: 1001 });
        expect(p1).toBeTruthy();
        expect(p2).toBe(p1);
        expect(probeCalls).toBe(1);
        finishProbe();
        await p1;

        // Within 10-minute interval, non-explicit probe is skipped
        expect(scheduler.maybeProbe({ plansDirExists: true, cliRunnerEnabled: true, sectionVisible: true, explicitRefresh: false, nowMs: 60_000 })).toBeNull();
        expect(probeCalls).toBe(1);

        // After 10-minute interval, probe runs again
        const p3 = scheduler.maybeProbe({ plansDirExists: true, cliRunnerEnabled: true, sectionVisible: true, explicitRefresh: false, nowMs: 10 * 60_000 + 2000 });
        expect(p3).toBeTruthy();
        expect(probeCalls).toBe(2);
        finishProbe();
        await p3;
    });

    it('resolves Windows npm .cmd shims to node + js entrypoint without shell: true and validates override names', async () => {
        const dir = makeTmpDir();
        const jsEntry = path.join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
        fs.mkdirSync(path.dirname(jsEntry), { recursive: true });
        fs.writeFileSync(jsEntry, '// mock cli\n', 'utf8');
        const cmdShim = path.join(dir, 'codex.cmd');
        fs.writeFileSync(cmdShim, '@ECHO off\r\n"%_prog%" "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n', 'utf8');

        const calls: Array<{ bin: string; args: readonly string[] }> = [];
        const res = await detectCliTool(
            DEFAULT_CLI_PROFILES.codex,
            async (bin, args) => {
                calls.push({ bin, args });
                return { exitCode: 0, stdout: 'codex-cli 2.0.0\n', stderr: '' };
            },
            {
                platform: 'win32',
                env: { PATH: dir, PATHEXT: '.EXE;.CMD;.BAT;.COM' },
            },
        );
        expect(res.available).toBe(true);
        expect(res.version).toBe('codex-cli 2.0.0');
        expect(res.resolvedPath).toBe(jsEntry);
        expect(calls).toEqual([{ bin: process.execPath, args: [jsEntry, '--version'] }]);

        // Unparseable .cmd shim reports helpful statusNote instead of missing
        const brokenDir = makeTmpDir();
        fs.writeFileSync(path.join(brokenDir, 'codex.cmd'), '@ECHO off\r\necho custom shim\r\n', 'utf8');
        const broken = await detectCliTool(
            DEFAULT_CLI_PROFILES.codex,
            async () => ({ exitCode: 1, stdout: '', stderr: '' }),
            {
                platform: 'win32',
                env: { PATH: brokenDir, PATHEXT: '.EXE;.CMD;.BAT;.COM' },
            },
        );
        expect(broken.available).toBe(false);
        expect(broken.source).toBe('path');
        expect(broken.statusNote).toContain('npm shim');

        // Override validation rejects arbitrary binary names and relative paths
        const evilPath = path.join(dir, 'evil.exe');
        fs.writeFileSync(evilPath, '', 'utf8');
        expect(validateCliOverridePath(evilPath).ok).toBe(false);
        expect(validateCliOverridePath('relative/codex.exe').ok).toBe(false);
        expect(validateCliOverridePath(cmdShim).ok).toBe(true);
    });

    it('defaults non-review invocations to no auto-approve and rejects concurrent runs for the same planId', async () => {
        const plan = makePlan({ id: '02-safe' });
        const claudeDefault = buildCliInvocation(plan, 'implement', 'Do work', DEFAULT_CLI_PROFILES['claude-code'], '/repo');
        expect(claudeDefault.args).toContain('default');
        expect(claudeDefault.args).not.toContain('acceptEdits');
        const claudeAuto = buildCliInvocation(plan, 'implement', 'Do work', DEFAULT_CLI_PROFILES['claude-code'], '/repo', { autoApprove: true });
        expect(claudeAuto.args).toContain('acceptEdits');

        const codexDefault = buildCliInvocation(plan, 'implement', 'Do work', DEFAULT_CLI_PROFILES.codex, '/repo');
        expect(codexDefault.args).not.toContain('--full-auto');
        const codexAuto = buildCliInvocation(plan, 'implement', 'Do work', DEFAULT_CLI_PROFILES.codex, '/repo', { autoApprove: true });
        expect(codexAuto.args).toContain('--full-auto');

        let releaseFirst!: () => void;
        let execCalls = 0;
        const ctrl = new PlanRunController({
            enabled: true,
            executor: async (_sp, signal) => {
                execCalls += 1;
                await new Promise<void>((resolve) => {
                    releaseFirst = resolve;
                    signal.addEventListener('abort', () => resolve());
                });
                return { exitCode: signal.aborted ? 130 : 0, stdout: 'ok', stderr: '' };
            },
        });
        const first = ctrl.runStep(plan, claudeDefault);
        const second = await ctrl.runStep(plan, claudeDefault);
        expect(execCalls).toBe(1);
        expect(second.phase).toBe('running');
        expect(ctrl.cancel(plan.id)).toBe(true);
        releaseFirst();
        const firstDone = await first;
        expect(firstDone.phase).toBe('cancelled');
    });

    it('auto-detects extension-bundled CLI binaries and checks local auth status', async () => {
        const home = makeTmpDir();
        const extBin = path.join(home, '.vscode', 'extensions', 'openai.chatgpt-26.1123.101703-win32-x64', 'bin', 'windows-x86_64', 'codex.exe');
        fs.mkdirSync(path.dirname(extBin), { recursive: true });
        fs.writeFileSync(extBin, '', 'utf8');
        const codexDir = path.join(home, '.codex');
        fs.mkdirSync(codexDir, { recursive: true });
        fs.writeFileSync(path.join(codexDir, 'auth.json'), '{"tokens":{}}', 'utf8');

        const codexRes = await detectCliTool(
            DEFAULT_CLI_PROFILES.codex,
            async (bin) => ({
                exitCode: bin === extBin ? 0 : 1,
                stdout: 'codex-cli 0.173.0\n',
                stderr: '',
            }),
            { platform: 'win32', env: {}, homedir: home },
        );
        expect(codexRes.available).toBe(true);
        expect(codexRes.source).toBe('extension');
        expect(codexRes.extensionDetected).toBe(true);
        expect(codexRes.authReady).toBe(true);
        expect(codexRes.resolvedPath).toBe(extBin);

        // Extension installed without binary reports extensionDetected + helpful statusNote
        const claudeExtDir = path.join(home, '.antigravity', 'extensions', 'anthropic.claude-code-2.0.0-win32-x64');
        fs.mkdirSync(claudeExtDir, { recursive: true });
        const claudeRes = await detectCliTool(
            DEFAULT_CLI_PROFILES['claude-code'],
            async () => ({ exitCode: 1, stdout: '', stderr: '' }),
            { platform: 'win32', env: {}, homedir: home },
        );
        expect(claudeRes.available).toBe(false);
        expect(claudeRes.extensionDetected).toBe(true);
        expect(claudeRes.authReady).toBe(false);
        expect(claudeRes.statusNote).toContain('extension detected');

        const redacted = redactCliStatusesForPrivacy([codexRes]);
        expect(redacted?.[0].resolvedPath).toBe('codex.exe');
    });

    it('parses stream-json / codex --json session IDs and runs allowlisted install + workflow dispatch', async () => {
        expect(parseCliStreamLine('claude-code', JSON.stringify({ type: 'system', session_id: 'abc-123' })).sessionId)
            .toBe('claude:abc-123');
        expect(parseCliStreamLine('codex', JSON.stringify({ type: 'thread.started', thread_id: 'th-999' })).sessionId)
            .toBe('codex:th-999');

        const jsEntry = path.join(makeTmpDir(), 'codex.js');
        const jsSpec = buildCliInvocation(makePlan(), 'implement', 'Do work', DEFAULT_CLI_PROFILES.codex, '/repo', {
            resolvedBinaryPath: jsEntry,
            autoApprove: true,
        });
        expect(jsSpec.command).toBe(process.execPath);
        expect(jsSpec.args[0]).toBe(jsEntry);
        expect(jsSpec.args).toContain('--json');

        // Setup guide lists install options and installCliTool runs allowlisted command + re-probes
        const guides = buildAllCliSetupGuides([
            { provider: 'claude-code', available: false, resolvedPath: null, version: null, source: 'missing' },
        ], { platform: 'win32', env: {}, homedir: makeTmpDir() });
        expect(guides.find(g => g.provider === 'claude-code')?.installOptions.length).toBeGreaterThan(0);

        const npmInstall = await installCliTool('codex', 'npm', {
            platform: 'linux',
            env: { PATH: '/usr/bin' },
            homedir: makeTmpDir(),
            execRunner: async (_file, args) => ({
                exitCode: args.includes('@openai/codex') ? 0 : 1,
                stdout: 'added 1 package',
                stderr: '',
            }),
            probeFn: async () => ({ exitCode: 0, stdout: 'codex-cli 0.173.0', stderr: '' }),
        });
        expect(npmInstall.ok).toBe(true);
        expect(npmInstall.detection.available).toBe(true);

        // PlanCliWorkflowHost: missing CLI returns interactive setup guide without modifying plan
        const ws = makeTmpDir();
        const plansDir = resolvePlansDir(ws);
        const created = createPlanScaffold(plansDir, { id: '2026-12-21-12-00-dispatch', title: 'Dispatch test' });
        expect(created.ok).toBe(true);
        const plan = parsePlanMarkdown(fs.readFileSync(created.planPath, 'utf8'), { filePath: created.planPath, workspaceRoot: ws });
        let enabledRunner = false;
        let plansUpdatedCount = 0;
        let providersRefreshedCount = 0;
        const missingHost = new PlanCliWorkflowHost({
            getWorkspaceRoot: () => ws,
            getPlansConfig: () => ({ plansDir, defaults: { planner: 'claude-code', implementer: 'codex', reviewer: 'claude-code' }, cliRunnerEnabled: enabledRunner }),
            getOverridePaths: () => ({}),
            saveOverridePath: () => {},
            enableCliRunner: () => { enabledRunner = true; },
            onPlansUpdated: () => { plansUpdatedCount += 1; },
            onProvidersRefreshNeeded: () => { providersRefreshedCount += 1; },
            onCliStatusesUpdated: () => {},
            probeFn: async () => ({ exitCode: 1, stdout: '', stderr: 'ENOENT' }),
        });
        const handoff = buildPlanHandoffPrompt(plan, 'implement', { workspaceRoot: ws, overrideProvider: 'codex' });
        const blockedRes = await missingHost.handleRunPlan(plan, handoff);
        expect(blockedRes.started).toBe(false);
        expect(blockedRes.messagePayload.command).toBe('planCliSetupGuide');
        expect(blockedRes.messagePayload.needsSetup).toBe(true);
        expect(enabledRunner).toBe(false);

        // Ready CLI auto-enables runner, writes todo/, streams session_id into plan.md, and refreshes providers
        const homeWithCodex = makeTmpDir();
        const binPath = path.join(homeWithCodex, '.vscode', 'extensions', 'openai.chatgpt-1.0.0', 'bin', 'windows-x86_64', 'codex.exe');
        fs.mkdirSync(path.dirname(binPath), { recursive: true });
        fs.writeFileSync(binPath, '', 'utf8');
        fs.mkdirSync(path.join(homeWithCodex, '.codex'), { recursive: true });
        fs.writeFileSync(path.join(homeWithCodex, '.codex', 'auth.json'), '{}', 'utf8');

        let finishExec!: () => void;
        const readyHost = new PlanCliWorkflowHost({
            getWorkspaceRoot: () => ws,
            getPlansConfig: () => ({ plansDir, defaults: { planner: 'claude-code', implementer: 'codex', reviewer: 'claude-code' }, cliRunnerEnabled: enabledRunner }),
            getOverridePaths: () => ({ codex: binPath }),
            saveOverridePath: () => {},
            enableCliRunner: () => { enabledRunner = true; },
            getCodexHomeDir: () => path.join(homeWithCodex, '.codex'),
            onPlansUpdated: () => { plansUpdatedCount += 1; },
            onProvidersRefreshNeeded: () => { providersRefreshedCount += 1; },
            onCliStatusesUpdated: () => {},
            probeFn: async () => ({ exitCode: 0, stdout: 'codex-cli 0.173.0', stderr: '' }),
            executor: async (_spec, _sig, onProgress) => {
                onProgress?.({ sessionId: 'codex:live-thread-1', message: 'Editing src/app.ts', stream: 'stdout' });
                await new Promise<void>((r) => { finishExec = r; });
                return { exitCode: 0, stdout: 'Done', stderr: '' };
            },
        });
        const runRes = await readyHost.handleRunPlan(plan, handoff, { ignoreAuthWarning: true });
        expect(runRes.started).toBe(true);
        expect(enabledRunner).toBe(true);
        finishExec();
        await new Promise(r => setTimeout(r, 30));

        const updatedPlan = parsePlanMarkdown(fs.readFileSync(created.planPath, 'utf8'), { filePath: created.planPath, workspaceRoot: ws });
        expect(updatedPlan.status).toBe('in_progress');
        expect(updatedPlan.linkedSessions.implementer).toBe('codex:live-thread-1');
        expect(plansUpdatedCount).toBeGreaterThan(0);
        expect(providersRefreshedCount).toBeGreaterThan(0);
    });
});
