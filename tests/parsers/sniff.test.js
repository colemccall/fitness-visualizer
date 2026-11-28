import './fixtures.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeZip, namedBuffer, SAMPLE_GPX } from './fixtures.js';
import { sniffKind, describeFile } from '../../src/parsers/sniff.js';

test('content decides the kind, whatever the name says', async () => {
  assert.equal(await sniffKind(await makeZip({ 'a.txt': 'x' }, 'export')), 'zip');
  assert.equal(await sniffKind(await makeZip({ 'a.txt': 'x' }, 'export.xml')), 'zip');
  assert.equal(await sniffKind(namedBuffer('﻿<?xml version="1.0"?><HealthData/>', 'blob')), 'xml');
  assert.equal(await sniffKind(namedBuffer(SAMPLE_GPX, 'run')), 'gpx');
  assert.equal(await sniffKind(namedBuffer('Activity ID,Activity Date\n1,2\n', 'activities')), 'csv');
  assert.equal(await sniffKind(namedBuffer('a,b\n1,2\n', 'x.csv')), 'csv');
  assert.equal(await sniffKind(namedBuffer('hello', 'notes')), 'unknown');
});

test('works on a browser Blob too', async () => {
  const zip = await makeZip({ 'a.txt': 'x' });
  const blob = new Blob([zip]);
  assert.equal(await sniffKind(blob), 'zip');
});

test('describeFile gives a copyable one-liner', () => {
  const s = describeFile({ name: 'export.zip', size: 58 * 1048576, type: 'application/zip' }, 'zip');
  assert.equal(s, '"export.zip", 58.0 MB, type application/zip, detected zip');
});
