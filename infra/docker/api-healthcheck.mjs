try {
  const response = await fetch('http://127.0.0.1:8787/readyz', {
    signal: AbortSignal.timeout(3_000),
  });
  if (!response.ok) process.exitCode = 1;
} catch {
  process.exitCode = 1;
}
