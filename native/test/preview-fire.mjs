// Preserve the existing Fire-only command.
process.argv.push('--fire')
await import('./preview-mounts.mjs')
