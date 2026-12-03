// Licences under which Nexus keeps a copy of a skill in the workspace (DEC-110). A skill may
// declare one of these identifiers, or the nearest LICENSE file above its SKILL.md may contain
// one of these texts. Anything else that is declared or found is refused; a skill with neither
// is installed with its licence shown as unknown, as before.

export const OPEN_LICENCES = ["MIT", "MIT-0", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "0BSD", "CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0", "Unlicense", "MPL-2.0"] as const;

export function openLicence(declared: string): string | null {
  const wanted = declared.trim().toLowerCase();
  return OPEN_LICENCES.find(id => id.toLowerCase() === wanted) ?? null;
}

/** Recognises the usual open licence texts. Returns null for anything else. */
export function detectLicence(text: string): string | null {
  const t = text.replace(/\s+/g, " ");
  if (/Apache License,? Version 2\.0/i.test(t)) return "Apache-2.0";
  if (/MIT No Attribution/i.test(t)) return "MIT-0";
  if (/Permission is hereby granted, free of charge, to any person obtaining a copy/i.test(t)) return "MIT";
  if (/Permission to use, copy, modify, and\/or distribute this software for any purpose with or without fee is hereby granted/i.test(t)) {
    return /provided that the above copyright notice and this permission notice appear in all copies/i.test(t) ? "ISC" : "0BSD";
  }
  if (/Redistribution and use in source and binary forms, with or without modification, are permitted/i.test(t)) {
    return /Neither the name/i.test(t) ? "BSD-3-Clause" : "BSD-2-Clause";
  }
  if (/CC0 1\.0 Universal/i.test(t)) return "CC0-1.0";
  if (/Attribution-ShareAlike 4\.0 International/i.test(t)) return "CC-BY-SA-4.0";
  if (/Attribution 4\.0 International/i.test(t)) return "CC-BY-4.0";
  if (/This is free and unencumbered software released into the public domain/i.test(t)) return "Unlicense";
  if (/Mozilla Public License,? (?:Version|v\.?) ?2\.0/i.test(t)) return "MPL-2.0";
  return null;
}

export const LICENCE_FILE = /^(?:LICEN[CS]E|COPYING)(?:[.-](?:md|txt|markdown))?$/i;
