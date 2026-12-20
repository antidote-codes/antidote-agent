// Questions in the terminal: yes/no, a choice, and a secret typed without echo.

import readline from 'node:readline';

export function terminalIO(input = process.stdin, output = process.stderr) {
  const interactive = Boolean(input.isTTY);

  function line(question) {
    return new Promise((resolve) => {
      const rl = readline.createInterface({ input, output, terminal: true });
      rl.question(question, (answer) => {
        rl.close();
        resolve(answer);
      });
      rl.on('SIGINT', () => {
        rl.close();
        output.write('\n');
        process.exit(130);
      });
    });
  }

  return {
    interactive,
    async ask(question, yesByDefault) {
      const answer = (await line(`${question} ${yesByDefault ? '[Y/n]' : '[y/N]'} `)).trim();
      if (answer === '') return yesByDefault;
      return /^y/i.test(answer);
    },
    line,
    secret(question) {
      // Raw mode: the characters are read one by one and never echoed.
      return new Promise((resolve) => {
        output.write(question);
        let value = '';
        const wasRaw = input.isRaw;
        input.setRawMode(true);
        input.resume();
        input.setEncoding('utf8');
        const done = (result) => {
          input.setRawMode(wasRaw);
          input.pause();
          input.removeListener('data', onData);
          output.write('\n');
          resolve(result);
        };
        const onData = (chunk) => {
          for (const char of chunk) {
            if (char === '\r' || char === '\n') return done(value);
            if (char === '\u0003') {
              input.setRawMode(wasRaw);
              output.write('\n');
              process.exit(130);
            }
            if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
            else if (char >= ' ') value += char;
          }
          return undefined;
        };
        input.on('data', onData);
      });
    },
  };
}
