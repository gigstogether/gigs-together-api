import { ESLint } from 'eslint';
import type { Linter } from 'eslint';

const ESLINT_INITIALIZATION_TIMEOUT_MS = 30_000; // 30 seconds for loading the configuration and plugins.

const eslint = new ESLint({
  overrideConfig: {
    languageOptions: {
      parserOptions: { project: false },
    },
  },
});

async function lintFileName(filePath: string): Promise<Linter.LintMessage[]> {
  const [result] = await eslint.lintText('export {};\n', { filePath });
  if (!result) {
    throw new Error(`ESLint did not check ${filePath}`);
  }
  return result.messages;
}

describe('eslintConfig', () => {
  beforeAll(async () => {
    await eslint.lintText('export {};\n', { filePath: 'src/example.ts' });
  }, ESLINT_INITIALIZATION_TIMEOUT_MS);

  it.each([
    'src/example.test.ts',
    'migrations/example.test.ts',
    'test/example.http.test.ts',
    'test/example.e2e.test.ts',
    'src/example.ts',
  ])('should accept the filename when it is %s', async (filePath) => {
    const messages = await lintFileName(filePath);

    expect(messages).toEqual([]);
  });

  it.each([
    'src/example.spec.ts',
    'migrations/example.spec.ts',
    'test/example.spec.ts',
    'test/example.e2e-spec.ts',
    'src/example.spec.helper.ts',
    'src/example.spec.test.ts',
  ])('should reject the filename when it is %s', async (filePath) => {
    const messages = await lintFileName(filePath);

    expect(messages).toContainEqual(
      expect.objectContaining({
        ruleId: 'vitest/consistent-test-filename',
        severity: 2,
      }),
    );
  });

  it.each([
    'src/example.test.ts',
    'migrations/example.test.ts',
    'test/example.http.test.ts',
  ])('should apply Vitest rules when the test file is %s', async (filePath) => {
    const [result] = await eslint.lintText(
      "it('should verify a result when called', () => {});\n",
      { filePath },
    );

    expect(result.messages).toContainEqual(
      expect.objectContaining({ ruleId: 'vitest/expect-expect', severity: 2 }),
    );
  });
});
