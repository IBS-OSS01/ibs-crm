// THE company name shown to people - one reference for the whole app. See companyNamesCore.js.
//   .env.local / build env:   VITE_COMPANY_NAME=AtoZ
import { makeCompanyNames } from './companyNamesCore.js'

const c = makeCompanyNames((import.meta.env || {}).VITE_COMPANY_NAME)

export const SINGLE_COMPANY = c.single
export const COMPANY_NAME = c.name
export const companyLabel = c.label            // companyLabel('UIPL') / companyLabel('Wayzim', { long: true })
export const visibleCompanies = c.visible      // visibleCompanies(['UIPL','Wayzim'])
