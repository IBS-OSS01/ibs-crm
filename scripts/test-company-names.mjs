// Checks the single company-name reference (src/lib/companyNamesCore.js).
import { makeCompanyNames } from '../src/lib/companyNamesCore.js'
let pass = 0, fail = 0
const t = (name, ok) => { if (ok) pass++; else { fail++; console.log('FAIL', name) } }

const multi = makeCompanyNames('')
t('multi: not single', multi.single === false)
t('multi: UIPL label', multi.label('UIPL') === 'UIPL')
t('multi: Wayzim short', multi.label('Wayzim') === 'Wayzim')
t('multi: Wayzim long', multi.label('Wayzim', { long: true }) === 'Wayzim Technology Co Ltd')
t('multi: both companies visible', multi.visible(['UIPL', 'Wayzim']).join() === 'UIPL,Wayzim')
t('multi: unknown key passes through', multi.label('Acme') === 'Acme')
t('multi: null -> empty', multi.label(null) === '')

const one = makeCompanyNames('  AtoZ ')
t('single: flag', one.single === true)
t('single: name trimmed', one.name === 'AtoZ')
t('single: UIPL shows name', one.label('UIPL') === 'AtoZ')
t('single: Wayzim shows name', one.label('Wayzim', { long: true }) === 'AtoZ')
t('single: second company hidden', one.visible(['UIPL', 'Wayzim']).join() === 'UIPL')
t('undefined env -> multi', makeCompanyNames(undefined).single === false)
console.log(`test-company-names: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
