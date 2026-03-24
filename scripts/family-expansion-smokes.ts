import assert from 'node:assert/strict';
import { compileBrowserOperatorTask } from '../src/lib/browser-intent.ts';

const runSmokes = async () => {
  console.log('Running browser family expansion smokes...');

  // 1. Search / Open Result
  const googleSearch = compileBrowserOperatorTask('search up React docs on google');
  assert.equal(googleSearch?.familyKind, 'search_open_result', 'Google search should compile to search_open_result family');

  // 2. Structured Extraction
  const extraction = compileBrowserOperatorTask('extract pricing table from github.com');
  assert.equal(extraction?.familyKind, 'structured_extraction', 'Extraction intent should compile to structured_extraction family');
  assert.equal(extraction?.targetDomain, 'github.com', 'Extraction should bind target domain');

  // 3. Form Fill / Submit
  const formFill = compileBrowserOperatorTask('fill contact form with John Doe on example.com');
  assert.equal(formFill?.familyKind, 'form_fill_submit', 'Form intent should compile to form_fill_submit family');
  assert.equal(formFill?.targetDomain, 'example.com', 'Form intent should extract target domain');
  assert.ok(formFill?.steps.some(s => s.kind === 'prepare-submit'), 'Form task should include prepare-submit step');

  // 4. Download / Upload
  const upload = compileBrowserOperatorTask('upload avatar.png to profile.example.com');
  assert.equal(upload?.familyKind, 'download_upload', 'Upload intent should compile to download_upload family');
  assert.equal(upload?.targetDomain, 'profile.example.com', 'Upload intent should extract target domain');
  assert.ok(upload?.steps.some(s => s.kind === 'prepare-upload'), 'Upload task should include prepare-upload step');
  assert.equal(upload?.sourceGoal, 'upload_file', 'Upload goal should be upload_file');

  const download = compileBrowserOperatorTask('download report.pdf from data.example.com');
  assert.equal(download?.familyKind, 'download_upload', 'Download intent should compile to download_upload family');
  assert.equal(download?.targetDomain, 'data.example.com', 'Download intent should extract target domain');
  assert.ok(download?.steps.some(s => s.kind === 'verify-file-operation'), 'Download task should include verify-file-operation step');
  assert.equal(download?.sourceGoal, 'download_file', 'Download goal should be download_file');

  // 5. Shopping
  const shopping = compileBrowserOperatorTask('buy a cheap mechanical keyboard under $50 on amazon');
  assert.equal(shopping?.familyKind, 'shopping', 'Shopping intent should preserve shopping family kind');
  assert.equal(shopping?.shoppingIntent?.intendedSideEffect, 'buy', 'Shopping effect should be parsed');
  assert.equal(shopping?.targetDomain, 'amazon.com', 'Shopping domain should be amazon.com');

  console.log('✓ All browser family expansion smokes passed.');
};

runSmokes().catch((err) => {
  console.error(err);
  process.exit(1);
});
