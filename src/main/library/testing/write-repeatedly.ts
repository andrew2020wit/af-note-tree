// Run as a separate process by a test that kills it in the middle of writing.
import { writeFileAtomically } from '../file-system';

const [filePath, ...characters] = process.argv.slice(2);

if (!filePath) {
  throw new Error('Pass a file path');
}

for (;;) {
  for (const character of characters) {
    await writeFileAtomically(filePath, character.repeat(2_000_000));
    process.stdout.write('.');
  }
}
