import { describe, it, expect, vi } from 'vitest'
import { WritableStreamBuffer } from 'stream-buffers'
import type { Workers } from '@wdio/types'

import ApiWorkerInstance from '../src/worker/WorkerInstance.js'

type WorkerHandlers = {
    _handleExit: (exitCode: number | null, signal: NodeJS.Signals | null) => void
    _handleMessage: (payload: unknown) => void
}

const createWorker = (retries: number) =>
    new ApiWorkerInstance(
        {} as WebdriverIO.Config,
        { cid: '0-0', specs: ['/specs/a.spec.js'], retries } as unknown as Workers.WorkerRunPayload,
        new WritableStreamBuffer(),
        new WritableStreamBuffer(),
        {}
    )

const exitPayload = (exitCode: number | null, signal: NodeJS.Signals | null) => {
    const worker = createWorker(2)
    const listener = vi.fn()
    worker.on('exit', listener)
    ;(worker as unknown as WorkerHandlers)._handleExit(exitCode, signal)

    expect(listener).toHaveBeenCalledTimes(1)
    return listener.mock.calls[0][0]
}

describe('ApiWorkerInstance exit', () => {
    it.each([0, 1, 130])('should keep the exit code %i of the worker process', (code) => {
        expect(exitPayload(code, null)).toEqual({
            cid: '0-0',
            exitCode: code,
            specs: ['/specs/a.spec.js'],
            retries: 2,
            signal: null,
        })
    })

    it.each([
        ['SIGKILL', 137],
        ['SIGSEGV', 139],
        ['SIGTERM', 143],
    ] as const)('should fail a worker that %s ended', (signal, exitCode) => {
        expect(exitPayload(null, signal)).toMatchObject({ exitCode, signal })
    })

    it('should fail a worker that ended with neither an exit code nor a signal', () => {
        expect(exitPayload(null, null)).toMatchObject({ exitCode: 1 })
    })
})

describe('ApiWorkerInstance spec file retries', () => {
    // The worker process sends the configured retries minus the retries it was started with
    it.each([
        { name: 'the first run with 1 retry configured', startedWith: -1, sent: 2, expected: 1 },
        { name: 'the first run with 3 retries configured', startedWith: -1, sent: 4, expected: 3 },
        { name: 'the first run with no retries configured', startedWith: -1, sent: 1, expected: 0 },
        { name: 'the last retry', startedWith: 0, sent: 1, expected: 0 },
    ])('should have $expected retries left after $name', ({ startedWith, sent, expected }) => {
        const worker = createWorker(startedWith)
        ;(worker as unknown as WorkerHandlers)._handleMessage({
            origin: 'worker',
            name: 'sessionStarted',
            content: { sessionId: 'api-0-0' },
            specFileRetries: sent,
        })

        expect(worker.retries).toBe(expected)
    })
})
