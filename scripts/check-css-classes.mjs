#!/usr/bin/env node
import { readFileSync, readdirSync } from 'node:fs'
import { resolve, join } from 'node:path'

// Allowed exceptions: classes used as inert modifiers alongside other classes
// .settings-entry is used on <button className="nav-item settings-entry"> where .nav-item carries all styling
const ALLOWLIST = [
  'settings-entry', // inert modifier on .nav-item
]

// Compute the src directory relative to this script
// Script is at: /mnt/.../DeepDive/scripts/check-css-classes.mjs
// We want: /mnt/.../DeepDive/src
const scriptFile = new URL(import.meta.url).pathname
const scriptDir = resolve(scriptFile, '..')
const srcDir = resolve(scriptDir, '../src')

/**
 * Recursively find all .tsx/.jsx files in a directory
 */
function findComponentFiles(dir) {
  const files = []
  const entries = readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...findComponentFiles(fullPath))
    } else if (entry.isFile() && /\.(tsx|jsx)$/.test(entry.name)) {
      files.push(fullPath)
    }
  }
  return files
}

/**
 * Extract class names from a className attribute value.
 * Handles:
 * 1. Static: className="a b c" and className='a b c'
 * 2. Template literal: className={`a ${cond ? 'b' : ''} c`}
 * 3. Expression forms: className={cond ? 'a b' : 'a'} and className={[...].filter(Boolean).join(' ')}
 */
function addClassTokens(classNames, raw) {
  if (!raw || !raw.trim()) return
  for (const cls of raw.trim().split(/\s+/)) {
    // Skip dynamic prefix/suffix fragments (e.g. 'foo-' or '-bar') and non-class punctuation
    if (!cls || cls.endsWith('-') || cls.startsWith('-')) continue
    if (/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(cls)) {
      classNames.add(cls)
    }
  }
}

function extractBalancedBrace(content, openIndex) {
  let depth = 0
  let quote = null
  for (let i = openIndex; i < content.length; i++) {
    const ch = content[i]
    const prev = i > 0 ? content[i - 1] : ''
    if (quote) {
      if (ch === quote && prev !== '\\') quote = null
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch
      continue
    }
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) return content.slice(openIndex + 1, i)
    }
  }
  return null
}

function extractClassNamesFromJsx(content) {
  const classNames = new Set()

  // 1. Static double-quoted: className="a b"
  const staticDoubleRegex = /className\s*=\s*"([^"]*)"/g
  let match
  while ((match = staticDoubleRegex.exec(content)) !== null) {
    addClassTokens(classNames, match[1])
  }

  // 2. Static single-quoted: className='a b'
  const staticSingleRegex = /className\s*=\s*'([^']*)'/g
  while ((match = staticSingleRegex.exec(content)) !== null) {
    addClassTokens(classNames, match[1])
  }

  // 3. Expression forms: className={...} (template literals, ternaries, array.filter(Boolean).join(' '))
  const exprStartRegex = /className\s*=\s*\{/g
  while ((match = exprStartRegex.exec(content)) !== null) {
    const braceIndex = match.index + match[0].length - 1
    const expr = extractBalancedBrace(content, braceIndex)
    if (!expr) continue
    // Strip .join(' ') / .join(" ") separators before extracting class string literals
    const cleaned = expr.replace(/\.join\(\s*['"][^'"]*['"]\s*\)/g, '')
    processExpressionContent(classNames, cleaned)
  }

  return classNames
}

function stripComparisonStrings(code) {
  return code
    .replace(/(?:===|!==|==|!=)\s*(?:'[^']*'|"[^"]*")/g, ' ')
    .replace(/(?:'[^']*'|"[^"]*")\s*(?:===|!==|==|!=)/g, ' ')
    .replace(/\.includes\(\s*(?:'[^']*'|"[^"]*")\s*\)/g, ' ')
}

function processExpressionContent(classNames, expr) {
  // Handle template literals inside the expression
  const tplRegex = /`([^`]*)`/g
  let match
  while ((match = tplRegex.exec(expr)) !== null) {
    processTemplateContent(classNames, match[1])
  }

  // Handle quoted string literals outside template literals, excluding comparison operands
  const withoutTpls = stripComparisonStrings(expr.replace(/`[^`]*`/g, ' '))
  const quoteRegex = /'([^']*)'|"([^"]*)"/g
  while ((match = quoteRegex.exec(withoutTpls)) !== null) {
    addClassTokens(classNames, match[1] ?? match[2] ?? '')
  }
}

/**
 * Helper to extract classes from template literal content
 */
function processTemplateContent(classNames, content) {
  // Extract static literal parts by replacing ${...} expressions with spaces,
  // while avoiding turning prefix-${var} into a bare "prefix-" token (handled by addClassTokens).
  const literalParts = content.replace(/\$\{[^}]*\}/g, ' ')
  addClassTokens(classNames, literalParts)

  // Extract every quoted string inside each ${...} interpolation independently
  const interpRegex = /\$\{([^}]*)\}/g
  let match
  while ((match = interpRegex.exec(content)) !== null) {
    const inner = stripComparisonStrings(match[1])
    const quoteRegex = /'([^']*)'|"([^"]*)"/g
    let qm
    while ((qm = quoteRegex.exec(inner)) !== null) {
      addClassTokens(classNames, qm[1] ?? qm[2] ?? '')
    }
  }
}

/**
 * Recursively find all .css files in src/styles
 */
function findStyleFiles(dir) {
  const files = []
  const entries = readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...findStyleFiles(fullPath))
    } else if (entry.isFile() && entry.name.endsWith('.css')) {
      files.push(fullPath)
    }
  }
  return files
}

/**
 * Extract class selectors from CSS content.
 * Handles: .foo, .foo:hover, .foo.bar, .a, .b { ... }, nested in @media, etc.
 * Returns bare class names without pseudo-selectors or combinators.
 */
function extractClassesFromCss(content) {
  const classes = new Set()

  // Match class selectors: .classname or .classname:pseudo or .classname.otherclass
  // Pattern: . followed by identifier (a-zA-Z0-9_-), optionally followed by :pseudo or .otherclass
  const classRegex = /\.([a-zA-Z0-9_-]+)/g
  let match

  while ((match = classRegex.exec(content)) !== null) {
    const className = match[1]
    if (className) {
      classes.add(className)
    }
  }

  return classes
}

// Main execution
const componentsDir = join(srcDir, 'components')
const appTsx = join(srcDir, 'App.tsx')
const stylesDir = join(srcDir, 'styles')
const indexCss = join(srcDir, 'index.css')

// Collect all referenced classes
const referencedClasses = new Map() // className -> Set of file paths

const componentFiles = findComponentFiles(componentsDir)

// Check if App.tsx exists
let allComponentFiles = [...componentFiles]
try {
  readdirSync(srcDir)
  if (readdirSync(srcDir).includes('App.tsx')) {
    allComponentFiles.push(appTsx)
  }
} catch {
  // Ignore
}

for (const filePath of allComponentFiles) {
  try {
    const content = readFileSync(filePath, 'utf-8')
    const classes = extractClassNamesFromJsx(content)
    for (const cls of classes) {
      // Skip empty classes
      if (!cls || cls.trim().length === 0) continue
      if (!referencedClasses.has(cls)) {
        referencedClasses.set(cls, [])
      }
      referencedClasses.get(cls).push(filePath)
    }
  } catch {
    // Silently ignore read errors
  }
}

// Collect all defined classes
const definedClasses = new Set()

const styleFiles = findStyleFiles(stylesDir)

// Also include index.css from src root
const allStyleFiles = [...styleFiles]
try {
  readdirSync(srcDir)
  if (readdirSync(srcDir).includes('index.css')) {
    allStyleFiles.push(indexCss)
  }
} catch {
  // Ignore
}

for (const filePath of allStyleFiles) {
  try {
    const content = readFileSync(filePath, 'utf-8')
    const classes = extractClassesFromCss(content)
    for (const cls of classes) {
      definedClasses.add(cls)
    }
  } catch {
    // Silently ignore read errors
  }
}

// Find missing classes
const missing = []
for (const [className, files] of referencedClasses) {
  // Skip empty classes
  if (!className || className.trim().length === 0) continue
  if (!definedClasses.has(className) && !ALLOWLIST.includes(className)) {
    missing.push({ className, files })
  }
}

// Report
if (missing.length === 0) {
  console.log('✓ All CSS classes are defined.')
  process.exit(0)
} else {
  missing.sort((a, b) => a.className.localeCompare(b.className))
  for (const { className, files } of missing) {
    const fileList = files.map(f => f.replace(srcDir, 'src')).join(', ')
    console.log(`${className} (${fileList})`)
  }
  process.exit(1)
}
