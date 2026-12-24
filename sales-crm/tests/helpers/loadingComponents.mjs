import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import React from 'react'
import { transformSync } from 'rolldown/utils'

// The existing render tests evaluate JSX in a VM. Load the real shared loaders
// there too, so tests exercise their markup rather than replacing them with stubs.
function load(name, components = {}) {
  const source = readFileSync(new URL(`../../src/component/${name}.jsx`, import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '').replace(/^export default .*$/gm, '')
  const context = vm.createContext({
    React, ...React, ...components,
    document: { body: {} }, createPortal: (element) => element,
  })
  vm.runInContext(transformSync(`${name}.jsx`, source, { jsx: { runtime: 'classic' } }).code, context)
  return vm.runInContext(name, context)
}

export const Loader = load('Loader')
export const ButtonContent = load('ButtonContent', { Loader })
export const LoadingSection = load('LoadingSection', { Loader })
