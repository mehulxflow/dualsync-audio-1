import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EQ_PRESETS,
  MAX_SPEAKER_CHANNELS,
  addSpeakerChannel,
  assignDistinctChannelDevices,
  checkBrowserCompatibility,
  clampEqDb,
  createInitialChannels,
  delayMsToSeconds,
  detectMatchingEqPreset,
  formatAudioTime,
  normalizeOutputDevices,
  removeSpeakerChannel,
  resetChannelsToDefaults,
  resolveDeviceDisplayName,
  volumePercentToGain,
} from './audioMath';

test('volumePercentToGain converts 0-200% boost range and honors mute', () => {
  assert.equal(volumePercentToGain(0, false), 0);
  assert.equal(volumePercentToGain(100, false), 1);
  assert.equal(volumePercentToGain(150, false), 1.5);
  assert.equal(volumePercentToGain(200, false), 2);
  assert.equal(volumePercentToGain(250, false), 2);
  assert.equal(volumePercentToGain(-10, false), 0);
  assert.equal(volumePercentToGain(180, true), 0);
});

test('delayMsToSeconds converts and clamps 0-5000 ms safely', () => {
  assert.equal(delayMsToSeconds(0), 0);
  assert.equal(delayMsToSeconds(125), 0.125);
  assert.equal(delayMsToSeconds(2450), 2.45);
  assert.equal(delayMsToSeconds(5000), 5);
  assert.equal(delayMsToSeconds(7500), 5);
  assert.equal(delayMsToSeconds(-20), 0);
});

test('EQ presets match exact specified values and detect preset id', () => {
  const flat = EQ_PRESETS.find((p) => p.id === 'flat');
  const vocals = EQ_PRESETS.find((p) => p.id === 'vocals');
  const bassBoost = EQ_PRESETS.find((p) => p.id === 'bass_boost');
  const crisp = EQ_PRESETS.find((p) => p.id === 'crisp_clarity');

  assert.deepEqual(flat?.bands, { bass: 0, mid: 0, high: 0 });
  assert.deepEqual(vocals?.bands, { bass: 1.8, mid: 2.0, high: -0.5 });
  assert.deepEqual(bassBoost?.bands, { bass: 4.0, mid: -0.5, high: 2.0 });
  assert.deepEqual(crisp?.bands, { bass: 1.0, mid: 1.0, high: 3.0 });

  assert.equal(detectMatchingEqPreset({ bass: 4.0, mid: -0.5, high: 2.0 }), 'bass_boost');
  assert.equal(detectMatchingEqPreset({ bass: 2.5, mid: 0, high: 0 }), 'custom');
  assert.equal(clampEqDb(9.5), 6);
  assert.equal(clampEqDb(-9.5), -6);
});

test('formatAudioTime formats mm:ss cleanly', () => {
  assert.equal(formatAudioTime(0), '0:00');
  assert.equal(formatAudioTime(9), '0:09');
  assert.equal(formatAudioTime(65), '1:05');
  assert.equal(formatAudioTime(243.8), '4:03');
  assert.equal(formatAudioTime(Number.NaN), '0:00');
});

test('speaker channel creation, addition, removal, and reset maintain invariants', () => {
  const devices = [
    { deviceId: 'bt-1', label: 'JBL Flip 6', groupId: 'g1' },
    { deviceId: 'bt-2', label: 'Sony WH-1000XM5', groupId: 'g2' },
    { deviceId: 'bt-3', label: 'Marshall Emberton', groupId: 'g3' },
  ];

  let channels = createInitialChannels(devices);
  assert.equal(channels.length, 2);
  assert.equal(channels[0].deviceId, 'bt-1');
  assert.equal(channels[1].deviceId, 'bt-2');

  // Cannot remove default channels 1 or 2
  assert.equal(removeSpeakerChannel(channels, channels[0].id).length, 2);

  // Adding channel 3 picks unassigned device bt-3
  channels = addSpeakerChannel(channels, devices);
  assert.equal(channels.length, 3);
  assert.equal(channels[2].index, 3);
  assert.equal(channels[2].deviceId, 'bt-3');

  // Mutate volume/delay and reset
  channels[0] = { ...channels[0], volumePercent: 185, delayMs: 140, isMuted: true };
  const reset = resetChannelsToDefaults(channels);
  assert.equal(reset[0].volumePercent, 100);
  assert.equal(reset[0].delayMs, 0);
  assert.equal(reset[0].isMuted, false);

  // Removing channel 3 works
  const removed = removeSpeakerChannel(channels, channels[2].id);
  assert.equal(removed.length, 2);

  // Cannot exceed MAX_SPEAKER_CHANNELS
  let maxed = channels;
  for (let i = 0; i < 20; i++) {
    maxed = addSpeakerChannel(maxed, devices);
  }
  assert.equal(maxed.length, MAX_SPEAKER_CHANNELS);
});

test('normalizeOutputDevices and assignDistinctChannelDevices avoid picking the same speaker twice on reload', () => {
  // Typical Chrome enumerateDevices() order: default & communications aliases for JBL come before Sony!
  const chromeRawOutputs = [
    { deviceId: 'default', label: 'Default - JBL Flip 6', groupId: 'grp-jbl' },
    { deviceId: 'communications', label: 'Communications - JBL Flip 6', groupId: 'grp-jbl' },
    { deviceId: 'id-jbl', label: 'JBL Flip 6', groupId: 'grp-jbl' },
    { deviceId: 'id-sony', label: 'Sony SRS-XB13', groupId: 'grp-sony' },
  ];

  const normalized = normalizeOutputDevices(chromeRawOutputs);
  assert.deepEqual(
    normalized.map((d) => d.deviceId),
    ['id-jbl', 'id-sony']
  );

  // Even if initial state had 'default' on both channels, assignDistinctChannelDevices separates them
  const initialBothDefault = createInitialChannels();
  const assigned = assignDistinctChannelDevices(initialBothDefault, chromeRawOutputs);
  assert.equal(assigned[0].deviceId, 'id-jbl');
  assert.equal(assigned[1].deviceId, 'id-sony');

  // If both channels had accidentally saved the same deviceId, reassign channel 2 to the second physical speaker
  const duplicateSaved = [
    { ...initialBothDefault[0], deviceId: 'id-jbl' },
    { ...initialBothDefault[1], deviceId: 'id-jbl' },
  ];
  const deduplicated = assignDistinctChannelDevices(duplicateSaved, chromeRawOutputs);
  assert.equal(deduplicated[0].deviceId, 'id-jbl');
  assert.equal(deduplicated[1].deviceId, 'id-sony');
});

test('resolveDeviceDisplayName shows real Bluetooth name when unlocked', () => {
  const devices = [{ deviceId: 'bt-1', label: 'Bose SoundLink Flex', groupId: 'g1' }];
  assert.equal(resolveDeviceDisplayName('bt-1', devices, true), 'Bose SoundLink Flex');
  assert.equal(
    resolveDeviceDisplayName('unknown', [], false),
    'System Default Output'
  );
});

test('checkBrowserCompatibility reports missing setSinkId or insecure context', () => {
  const ok = checkBrowserCompatibility({
    supportsSetSinkId: true,
    isSecureContext: true,
    supportsDisplayMedia: true,
  });
  assert.equal(ok.isFullySupported, true);
  assert.equal(ok.reasons.length, 0);

  const unsupported = checkBrowserCompatibility({
    supportsSetSinkId: false,
    isSecureContext: false,
    supportsDisplayMedia: false,
  });
  assert.equal(unsupported.isFullySupported, false);
  assert.equal(unsupported.reasons.length, 3);
});
