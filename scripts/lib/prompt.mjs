/**
 * Terminal prompts for the setup scripts. Hidden input never echoes and
 * refuses to run when stdin is not a terminal, so secrets cannot be piped
 * in or end up in a log.
 */
import readline from "node:readline";

export function requireTty() {
  if (!process.stdin.isTTY) {
    console.error("Run this in an interactive terminal. Input cannot be piped in.");
    process.exit(1);
  }
}

/** Visible question. */
export function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

/** Hidden question: nothing is shown while typing or pasting. */
export function askHidden(question) {
  requireTty();
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stdout.write(question);
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (raw) => {
      // Terminals wrap pastes in ESC[200~ … ESC[201~ (bracketed paste): drop those markers.
      const chunk = raw.replace(/\u001b\[20[01]~/g, "");
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.removeListener("data", onData);
          process.stdout.write("\n");
          resolve(value.trim());
          return;
        }
        if (ch === "\u0003") {
          stdin.setRawMode(false);
          process.stdout.write("\n");
          process.exit(130);
        }
        if (ch === "\u007f" || ch === "\b") {
          if (value) process.stdout.write("\b \b");
          value = value.slice(0, -1);
          continue;
        }
        if (ch >= " " && ch !== "\u007f") {
          value += ch;
          process.stdout.write("•");
        }
      }
    };
    stdin.on("data", onData);
  });
}

export async function confirm(question) {
  const answer = await ask(`${question} (y/N) `);
  return /^y(es)?$/i.test(answer);
}

/** "postgresql://user:***@host:port/db" -> "host:port/db" for display. */
export function describeDbUrl(url) {
  try {
    const u = new URL(url);
    return `${u.hostname}:${u.port || 5432}${u.pathname}`;
  } catch {
    return "(unreadable DATABASE_URL)";
  }
}
