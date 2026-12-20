import test from 'node:test';
import assert from 'node:assert/strict';
import { componentHarness } from './helpers/componentHarness.mjs';

const flush = () => new Promise((resolve) => setImmediate(resolve));
async function start({ privacy = 'standard', compact = true } = {}) {
    const requests = [];
    const pending = Promise.withResolvers();
    let installed = false;
    const ui = await componentHarness('src/window/Config/pages/Models/SpeechComponent.jsx', 'SpeechComponent', {
        invoke: async (cmd, params) => {
            if (cmd === 'speech_component_status')
                return {
                    compact,
                    installed,
                    target: 'Windows x64',
                    version: '3.0.17',
                    bytes: 18_000_000,
                    required: 68_000_000,
                };
            requests.push([cmd, params]);
            if (cmd === 'speech_component_change') {
                await pending.promise;
                installed = true;
            }
        },
    });
    const render = () => ui.render({ privacy });
    render();
    await flush();
    const click = (key) =>
        ui.find(render(), (node) => node.type === 'Button' && node.props.children.includes('models.pack_' + key)).props;
    const approve = () => ui.find(render(), (node) => node.type === 'Checkbox').props.onValueChange(true);
    return {
        requests,
        pending,
        approve,
        click,
        render,
        setMode(mode) {
            privacy = mode;
            render();
        },
    };
}
test('standard installations never display or download an optional pack', async () => {
    const h = await start({ compact: false });
    assert.equal(h.render(), null);
    assert.deepEqual(h.requests, []);
});
test('device-only compact installation permits explicit offline import, blocks download and ignores double-clicks', async () => {
    const h = await start({ privacy: 'device_only' });
    await h.click('import').onPress();
    h.approve();
    assert.equal(h.click('download').isDisabled, true);
    await h.click('download').onPress();
    assert.deepEqual(h.requests, []);
    const button = h.click('import');
    const job = button.onPress();
    await button.onPress();
    assert.deepEqual(h.requests, [['speech_component_change', { action: 'import', accepted: true }]]);
    h.pending.resolve();
    await job;
    assert.equal(h.click('remove').isDisabled, true);
});
test('privacy changes interrupt the component download and a failed transfer remains retryable', async () => {
    const h = await start();
    h.approve();
    const job = h.click('download').onPress();
    h.setMode('device_only');
    assert.equal(h.requests[1][0], 'speech_component_cancel');
    h.pending.reject(Error('interrupted'));
    await job;
    assert.equal(h.click('download').isDisabled, true);
    assert.equal(h.click('import').isDisabled, false);
});
