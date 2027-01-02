import { withX402RequestLog } from "../_lib/x402-request-log.mjs";
import { previewRateLimit } from "../_lib/preview-rate-limit.mjs";
// One Vercel function serving several paid x402 tools: /api/x402/<tool>
// Each tool follows the Store Check flow (verify -> run -> settle only on a real answer). See api/_lib/x402-paid.mjs.
import { servePaid } from "../_lib/x402-paid.mjs";
import { parseJsonObjectBody, sendJsonError } from "../_lib/json-body.mjs";
import { preflightTool } from "../_lib/x402tools/preflight.mjs";
import { packageGuardTool } from "../_lib/x402tools/package-guard.mjs";
import { storePolicyTool } from "../_lib/x402tools/store-policy.mjs";
import { domainTrustTool } from "../_lib/x402tools/domain-trust.mjs";
import { emailCheckTool } from "../_lib/x402tools/email-check.mjs";
import { injectionScreenTool } from "../_lib/x402tools/injection-screen.mjs";
import { pageReadTool } from "../_lib/x402tools/page-read.mjs";
import { tokenSafetyTool } from "../_lib/x402tools/token-safety.mjs";
import { vatCheckTool } from "../_lib/x402tools/vat-check.mjs";
import { eudrScopeCheckTool } from "../_lib/x402tools/eudr-scope-check.mjs";
import { shopifyTaxFilingCheckTool } from "../_lib/x402tools/shopify-tax-filing-check.mjs";
import { fxRateTool } from "../_lib/x402tools/fx-rate.mjs";
import { endpointTrustTool } from "../_lib/x402tools/endpoint-trust.mjs";
import { sanctionsScreenTool } from "../_lib/x402tools/sanctions-screen.mjs";
import { txGuardTool } from "../_lib/x402tools/tx-guard.mjs";
import { ibanCheckTool } from "../_lib/x402tools/iban-check.mjs";
import { signOrStopTool } from "../_lib/x402tools/sign-or-stop.mjs";
import { sourceSearchTool, servePreview as sourceSearchPreview } from "../_lib/x402tools/source-search.mjs";
import { csvPreflightTool, servePreview as csvPreflightPreview } from "../_lib/x402tools/csv-preflight.mjs";
import { mydataPrecheckTool, servePreview as mydataPrecheckPreview, DISCLAIMER as MYDATA_DISCLAIMER } from "../_lib/x402tools/mydata-precheck.mjs";
import { vendorLegalAuditTool, serveVendorLegalPreview } from "../_lib/x402tools/vendor-legal-audit.mjs";
import { wcagPageAuditTool } from "../_lib/x402tools/wcag-page-audit.mjs";
import { cookieConsentAuditTool } from "../_lib/x402tools/cookie-consent-audit.mjs";
import { storeSocialProofAuditTool } from "../_lib/x402tools/store-social-proof-audit.mjs";
import { checkoutTrustAuditTool } from "../_lib/x402tools/checkout-trust-audit.mjs";
import { formFrictionAuditTool } from "../_lib/x402tools/form-friction-audit.mjs"; import { pricingTrustAuditTool } from "../_lib/x402tools/pricing-trust-audit.mjs"; import { invoicePayGuardTool } from "../_lib/x402tools/invoice-pay-guard.mjs"; import { affiliateProgramAuditTool } from "../_lib/x402tools/affiliate-program-audit.mjs"; import { subscriptionRecoveryReadinessTool } from "../_lib/x402tools/subscription-recovery-readiness.mjs"; import { reviewSchemaMismatchTool } from "../_lib/x402tools/review-schema-mismatch.mjs"; import { emailCaptureAuditTool } from "../_lib/x402tools/email-capture-audit.mjs"; import { wooUcpReadinessTool } from "../_lib/x402tools/woo-ucp-readiness.mjs"; import { returnsShippingClarityTool } from "../_lib/x402tools/returns-shipping-clarity.mjs"; import { sellerProofClaimAuditTool } from "../_lib/x402tools/seller-proof-claim-audit.mjs"; import { giftCardBuyGuardTool, digitalProductDetailGuardTool, invoiceCreateGuardTool, checkoutTotalGuardTool, topupBuyGuardTool, esimBuyGuardTool, invoiceStatusGuardTool } from "../_lib/x402tools/commerce-invoice-guards.mjs";
import { lookalikeDomainScanTool } from "../_lib/x402tools/lookalike-domain-scan.mjs";
import { eoriCheckTool } from "../_lib/x402tools/eori-check.mjs";
import { npmLicenseAuditTool } from "../_lib/x402tools/npm-license-audit.mjs";
import { securityTxtAuditTool } from "../_lib/x402tools/security-txt-audit.mjs";
import { privacyPolicyGdprGapTool } from "../_lib/x402tools/privacy-policy-gdpr-gap.mjs";
import { saasPricingPageExtractTool } from "../_lib/x402tools/saas-pricing-page-extract.mjs";
import { pypiLicenseAuditTool } from "../_lib/x402tools/pypi-license-audit.mjs";
import { openapiAgentReadinessAuditTool } from "../_lib/x402tools/openapi-agent-readiness-audit.mjs";
import { adstxtAuditTool } from "../_lib/x402tools/adstxt-audit.mjs";
import { fatcaGiinCheckTool } from "../_lib/x402tools/fatca-giin-check.mjs";
import { micLookupTool } from "../_lib/x402tools/mic-lookup.mjs";
import { nonprofitEligibilityCheckTool } from "../_lib/x402tools/nonprofit-eligibility-check.mjs";
import { companyEnrichTool } from "../_lib/x402tools/company-enrich.mjs";
import { webSearchTool } from "../_lib/x402tools/web-search.mjs";
import { weatherTool } from "../_lib/x402tools/weather.mjs";
import { rtlFixTool } from "../_lib/x402tools/rtl-fix.mjs";
import { ukOfficersPscTool } from "../_lib/x402tools/uk-officers-psc.mjs";
import { emailSendTool } from "../_lib/x402tools/email-send.mjs";
import { grantsSearchTool } from "../_lib/x402tools/grants-search.mjs";
import { cryptoPriceTool } from "../_lib/x402tools/crypto-price.mjs";
import { weatherForecastTool } from "../_lib/x402tools/weather-forecast.mjs";
import { fundingRatesTool } from "../_lib/x402tools/funding-rates.mjs";
import { polymarketOddsTool } from "../_lib/x402tools/polymarket-odds.mjs";
import { stockQuoteTool } from "../_lib/x402tools/stock-quote.mjs";
import { gasFeesTool } from "../_lib/x402tools/gas-fees.mjs";
import { gasVerdictTool } from "../_lib/x402tools/x402-gas-verdict.mjs";
import { nearRailFitTool } from "../_lib/x402tools/near-rail-fit.mjs";
import { methodFitTool } from "../_lib/x402tools/x402-method-fit.mjs";
import { dependencyTrustVerdictTool } from "../_lib/x402tools/dependency-trust-verdict.mjs";
import { specDriftTool } from "../_lib/x402tools/x402-spec-drift.mjs";
import { outageCostTool } from "../_lib/x402tools/x402-facilitator-outage-cost.mjs";
import { identityBindingTool } from "../_lib/x402tools/x402-identity-binding.mjs";
import { yamlJsonTool } from "../_lib/x402tools/x402-yaml-json.mjs";
import { xmlJsonTool } from "../_lib/x402tools/x402-xml-json.mjs";
import { jsonFlattenTool } from "../_lib/x402tools/x402-json-flatten.mjs";
import { localeNumberTool } from "../_lib/x402tools/x402-locale-number.mjs";
import { jsonPathTool } from "../_lib/x402tools/x402-jsonpath.mjs";
import { githubRepoStatsTool } from "../_lib/x402tools/x402-github-repo-stats.mjs";
import { awsFiatVerdictTool } from "../_lib/x402tools/x402-aws-fiat-verdict.mjs";
import { emailDnsVerdictTool } from "../_lib/x402tools/x402-email-dns-verdict.mjs";
import { sslExpiryVerdictTool } from "../_lib/x402tools/x402-ssl-expiry-verdict.mjs";
import { llmsTxtVerdictTool } from "../_lib/x402tools/x402-llms-txt-verdict.mjs";
import { agentJobAuditTool } from "../_lib/x402tools/agent-job-audit.mjs";
import { readinessVerdictTool } from "../_lib/x402tools/x402-readiness-verdict.mjs";
import { refundPromiseVerdictTool } from "../_lib/x402tools/x402-refund-promise-verdict.mjs";
import { tradeVerdictTool } from "../_lib/x402tools/x402-trade-verdict.mjs";
import { trendingCoinsTool } from "../_lib/x402tools/trending-coins.mjs";
import { cryptoNewsTool } from "../_lib/x402tools/crypto-news.mjs";
import { swapQuoteTool } from "../_lib/x402tools/swap-quote.mjs";
import { ensLookupTool } from "../_lib/x402tools/ens-lookup.mjs";
import { defiYieldsTool } from "../_lib/x402tools/defi-yields.mjs";
import { walletBalanceTool } from "../_lib/x402tools/wallet-balance.mjs";
import { baseTxTool } from "../_lib/x402tools/base-tx.mjs";
import { erc20AllowanceTool } from "../_lib/x402tools/erc20-allowance.mjs";
import { stablecoinPegTool } from "../_lib/x402tools/stablecoin-peg.mjs";
import { paymentQrTool } from "../_lib/x402tools/payment-qr.mjs";
import { sigVerifyTool } from "../_lib/x402tools/sig-verify.mjs";
import { bridgeQuoteTool } from "../_lib/x402tools/bridge-quote.mjs";
import { walletMulticallTool } from "../_lib/x402tools/wallet-multicall.mjs";
import { cryptoHistoryTool } from "../_lib/x402tools/crypto-history.mjs";
import { invoiceUsdcTool } from "../_lib/x402tools/invoice-usdc.mjs";
import { portfolioValueTool } from "../_lib/x402tools/portfolio-value.mjs";
import { paymentProofTool } from "../_lib/x402tools/payment-proof.mjs";
import { gasCostEstimateTool } from "../_lib/x402tools/gas-cost-estimate.mjs";
import { priceBenchTool } from "../_lib/x402tools/x402-price-bench.mjs";
import { priceForgeTool } from "../_lib/x402tools/x402-price-forge.mjs";
import { billAuditTool } from "../_lib/x402tools/x402-bill-audit.mjs";
import { sellerScoreTool } from "../_lib/x402tools/x402-seller-score.mjs";
import { sellerHealthTool } from "../_lib/x402tools/x402-seller-health.mjs";
import { toolFinderTool } from "../_lib/x402tools/x402-tool-finder.mjs";
import { nicheScannerTool } from "../_lib/x402tools/x402-niche-scanner.mjs";
import { scoutSnapshotTool } from "../_lib/x402tools/x402-scout-snapshot.mjs";
import { buyAdvisorTool } from "../_lib/x402tools/x402-buy-advisor.mjs";
import { sellerCompareTool } from "../_lib/x402tools/x402-seller-compare.mjs";
import { catalogStatsTool } from "../_lib/x402tools/x402-catalog-stats.mjs";
import { spendForecastTool } from "../_lib/x402tools/x402-spend-forecast.mjs";
import { latencyProbeTool } from "../_lib/x402tools/x402-latency-probe.mjs";
import { bulkQuoteTool } from "../_lib/x402tools/x402-bulk-quote.mjs";
import { manifestForgeTool } from "../_lib/x402tools/x402-manifest-forge.mjs";
import { facilitatorCheckTool } from "../_lib/x402tools/x402-facilitator-check.mjs";
import { slaProbeTool } from "../_lib/x402tools/x402-sla-probe.mjs";
import { manifestDiffTool } from "../_lib/x402tools/x402-manifest-diff.mjs";
import { compatCheckTool } from "../_lib/x402tools/x402-compat-check.mjs";
import { usdcDeliverabilityTool } from "../_lib/x402tools/usdc-deliverability-check.mjs";
import { billIntegrityTool } from "../_lib/x402tools/bill-integrity-check.mjs";
import { claimVerdictTool } from "../_lib/x402tools/claim-verdict.mjs";
import { techStackDetectTool } from "../_lib/x402tools/tech-stack-detect.mjs";
import { secEdgarFilingsTool } from "../_lib/x402tools/sec-edgar-filings.mjs";
import { geoAiVisibilityAuditTool } from "../_lib/x402tools/geo-ai-visibility-audit.mjs";
import { companyDossierTool } from "../_lib/x402tools/company-dossier.mjs";
import { agentPayGuardTool } from "../_lib/x402tools/agent-pay-guard.mjs";
import { baseTokenVerdictTool } from "../_lib/x402tools/base-token-verdict.mjs";
import { webPageMarkdownTool } from "../_lib/x402tools/web-page-markdown.mjs";
import { defiMarketIntelTool } from "../_lib/x402tools/defi-market-intel.mjs";
import { domainIntelFullTool } from "../_lib/x402tools/domain-intel-full.mjs";
import { txAuditTool } from "../_lib/x402tools/x402-tx-audit.mjs";
import { priceCheckTool } from "../_lib/x402tools/x402-price-check.mjs";
import { spendScanTool } from "../_lib/x402tools/x402-spend-scan.mjs";
import { revenueScanTool } from "../_lib/x402tools/x402-revenue-scan.mjs";
import { priceRankTool } from "../_lib/x402tools/x402-price-rank.mjs";
import { marketPulseTool } from "../_lib/x402tools/x402-market-pulse.mjs";
import { settleVerifyTool } from "../_lib/x402tools/x402-settle-verify.mjs";
import { receiptVerdictTool } from "../_lib/x402tools/x402-receipt-verdict.mjs";
import { sellerDashboardTool } from "../_lib/x402tools/x402-seller-dashboard.mjs";
import { bulkProbeTool } from "../_lib/x402tools/x402-bulk-probe.mjs";
import { tokenSnapshotTool } from "../_lib/x402tools/x402-token-snapshot.mjs";
import { tokenCompareTool } from "../_lib/x402tools/x402-token-compare.mjs";
import { tokenRangeTool } from "../_lib/x402tools/x402-token-range.mjs";
import { tokenVolatilityTool } from "../_lib/x402tools/x402-token-volatility.mjs";
import { nicheAuditTool } from "../_lib/x402tools/x402-niche-audit.mjs";
import { listingQualityTool } from "../_lib/x402tools/x402-listing-quality.mjs";
import { colorContrastTool } from "../_lib/x402tools/x402-color-contrast.mjs";
import { utmBuilderTool } from "../_lib/x402tools/x402-utm-builder.mjs";
import { payDecodeTool } from "../_lib/x402tools/x402-pay-decode.mjs";
import { mdTableTool } from "../_lib/x402tools/x402-md-table.mjs";
import { htmlEscapeTool } from "../_lib/x402tools/x402-html-escape.mjs";
import { durationTool } from "../_lib/x402tools/x402-duration-format.mjs";
import { macInfoTool } from "../_lib/x402tools/x402-mac-info.mjs";
import { jwtDecodeTool } from "../_lib/x402tools/x402-jwt-decode.mjs";
import { filenameCleanTool } from "../_lib/x402tools/x402-filename-clean.mjs";
import { percentTool } from "../_lib/x402tools/x402-percent.mjs";
import { geoDistanceTool } from "../_lib/x402tools/x402-geo-distance.mjs";
import { grammarCountTool } from "../_lib/x402tools/x402-grammar-count.mjs";
import { dateMathTool } from "../_lib/x402tools/x402-date-math.mjs";
import { cardValidateTool } from "../_lib/x402tools/x402-card-validate.mjs";
import { tomlJsonTool } from "../_lib/x402tools/x402-toml-json.mjs";
import { listFormatTool } from "../_lib/x402tools/x402-list-format.mjs";
import { textWrapTool } from "../_lib/x402tools/x402-text-wrap.mjs";
import { textStatsTool } from "../_lib/x402tools/x402-text-stats.mjs";
import { rotShiftTool } from "../_lib/x402tools/x402-rot-shift.mjs";
import { textExtractTool } from "../_lib/x402tools/x402-text-extract.mjs";
import { byteSizeTool } from "../_lib/x402tools/x402-byte-size.mjs";
import { urlParseTool } from "../_lib/x402tools/x402-url-parse.mjs";
import { sentencesTool } from "../_lib/x402tools/x402-sentences.mjs";
import { wordFrequencyTool } from "../_lib/x402tools/x402-word-frequency.mjs";
import { textCaseTool } from "../_lib/x402tools/x402-text-case.mjs";
import { csvTransposeTool } from "../_lib/x402tools/x402-csv-transpose.mjs";
import { stripHtmlTool } from "../_lib/x402tools/x402-strip-html.mjs";
import { timeAgoTool } from "../_lib/x402tools/x402-time-ago.mjs";
import { numAbbreviateTool } from "../_lib/x402tools/x402-num-abbreviate.mjs";
import { sortLinesTool } from "../_lib/x402tools/x402-sort-lines.mjs";
import { lineNumbersTool } from "../_lib/x402tools/x402-line-numbers.mjs";
import { urlEncodeTool } from "../_lib/x402tools/x402-url-encode.mjs";
import { iniJsonTool } from "../_lib/x402tools/x402-ini-json.mjs";
import { plistJsonTool } from "../_lib/x402tools/x402-plist-json.mjs";
import { envParseTool } from "../_lib/x402tools/x402-env-parse.mjs";
import { timestampConvertTool } from "../_lib/x402tools/x402-timestamp-convert.mjs";
import { soundexTool } from "../_lib/x402tools/x402-soundex.mjs";
import { readingTimeTool } from "../_lib/x402tools/x402-reading-time.mjs";
import { extractEmailsTool } from "../_lib/x402tools/x402-extract-emails.mjs";
import { colorConvertTool } from "../_lib/x402tools/x402-color-convert.mjs";
import { passwordStrengthTool } from "../_lib/x402tools/x402-password-strength.mjs";
import { extractPhonesTool } from "../_lib/x402tools/x402-extract-phones.mjs";
import { extractDomainsTool } from "../_lib/x402tools/x402-extract-domains.mjs";
import { parseNameTool } from "../_lib/x402tools/x402-parse-name.mjs";
import { stripAccentsTool } from "../_lib/x402tools/x402-strip-accents.mjs";
import { normalizeWhitespaceTool } from "../_lib/x402tools/x402-normalize-whitespace.mjs";
import { alphabetIndexTool } from "../_lib/x402tools/x402-alphabet-index.mjs";
import { extractIpsTool } from "../_lib/x402tools/x402-extract-ips.mjs";
import { countryCodesTool } from "../_lib/x402tools/x402-country-codes.mjs";
import { extractNumbersTool } from "../_lib/x402tools/x402-extract-nums.mjs";
import { stripMarkdownTool } from "../_lib/x402tools/x402-strip-markdown.mjs";
import { urlResolveTool } from "../_lib/x402tools/x402-url-resolve.mjs";
import { extractTimesTool } from "../_lib/x402tools/x402-extract-times.mjs";
import { extractMoneyTool } from "../_lib/x402tools/x402-extract-money.mjs";
import { isoWeekTool } from "../_lib/x402tools/x402-iso-week.mjs";
import { extractMacsTool } from "../_lib/x402tools/x402-extract-macs.mjs";
import { fiscalQuarterTool } from "../_lib/x402tools/x402-fiscal-quarter.mjs";
import { extractCashtagsTool } from "../_lib/x402tools/x402-extract-cashtags.mjs";
import { extractHexColorsTool } from "../_lib/x402tools/x402-extract-hex-colors.mjs";
import { extractRgbColorsTool } from "../_lib/x402tools/x402-extract-rgb-colors.mjs";
import { extractTimezonesTool } from "../_lib/x402tools/x402-extract-timezones.mjs";
import { extractPortsTool } from "../_lib/x402tools/x402-extract-ports.mjs";
import { extractMeasurementsTool } from "../_lib/x402tools/x402-extract-measurements.mjs";
import { extractMdLinksTool } from "../_lib/x402tools/x402-extract-md-links.mjs";
import { extractHandlesTool } from "../_lib/x402tools/x402-extract-handles.mjs";
import { extractEmojisTool } from "../_lib/x402tools/x402-extract-emojis.mjs";
import { extractCodeBlocksTool } from "../_lib/x402tools/x402-extract-code-blocks.mjs";
import { extractUuidsTool } from "../_lib/x402tools/x402-extract-uuids.mjs";
import { extractRomanNumeralsTool } from "../_lib/x402tools/x402-extract-roman-numerals.mjs";
import { numberWordsTool } from "../_lib/x402tools/x402-number-words.mjs";
import { extractQuotesTool } from "../_lib/x402tools/x402-extract-quotes.mjs";
import { extractFilePathsTool } from "../_lib/x402tools/x402-extract-file-paths.mjs";
import { extractTemperaturesTool } from "../_lib/x402tools/x402-extract-temperatures.mjs";
import { extractVersionsTool } from "../_lib/x402tools/x402-extract-versions.mjs";
import { extractPalindromesTool } from "../_lib/x402tools/x402-extract-palindromes.mjs";
import { extractHashtagsTool } from "../_lib/x402tools/x402-extract-hashtags.mjs";
import { extractAcronymsTool } from "../_lib/x402tools/x402-extract-acronyms.mjs";
import { extractCoordinatesTool } from "../_lib/x402tools/x402-extract-coordinates.mjs";
import { extractDistancesTool } from "../_lib/x402tools/x402-extract-distances.mjs";
import { extractVolumesTool } from "../_lib/x402tools/x402-extract-volumes.mjs";
import { extractSpeedsTool } from "../_lib/x402tools/x402-extract-speeds.mjs";
import { extractFractionsTool } from "../_lib/x402tools/x402-extract-fractions.mjs";
import { extractElevationsTool } from "../_lib/x402tools/x402-extract-elevations.mjs";
import { extractBearingsTool } from "../_lib/x402tools/x402-extract-bearings.mjs";
import { extractDimensionsTool } from "../_lib/x402tools/x402-extract-dimensions.mjs";
import { extractAgesTool } from "../_lib/x402tools/x402-extract-ages.mjs";
import { extractAnglesTool } from "../_lib/x402tools/x402-extract-angles.mjs";
import { extractGeohashesTool } from "../_lib/x402tools/x402-extract-geohashes.mjs";
import { extractIsbnsTool } from "../_lib/x402tools/x402-extract-isbns.mjs";
import { extractRatiosTool } from "../_lib/x402tools/x402-extract-ratios.mjs";
import { cronNextRunTool } from "../_lib/x402tools/x402-cron-next-run.mjs";
import { urlNormalizeTool } from "../_lib/x402tools/x402-url-normalize.mjs";
import { rotCipherTool } from "../_lib/x402tools/x402-rot-cipher.mjs";
import { romanConvertTool } from "../_lib/x402tools/x402-roman-convert.mjs";
import { extractDatesTool } from "../_lib/x402tools/x402-extract-dates.mjs";
import { swiftBicTool } from "../_lib/x402tools/x402-swift-bic.mjs";
import { natoAlphabetTool } from "../_lib/x402tools/x402-nato-alphabet.mjs";
import { t9Tool } from "../_lib/x402tools/x402-t9.mjs";
import { slugifyTool } from "../_lib/x402tools/x402-slugify.mjs";
import { regexTool } from "../_lib/x402tools/x402-regex.mjs";
import { base64Tool } from "../_lib/x402tools/x402-base64.mjs";
import { emailValidateTool } from "../_lib/x402tools/x402-email-validate.mjs";
import { srtShiftTool } from "../_lib/x402tools/x402-srt-shift.mjs";
import { supportReplyTool } from "../_lib/x402tools/x402-support-reply.mjs";
import { phoneValidateTool } from "../_lib/x402tools/x402-phone-validate.mjs";
import { lotteryTool } from "../_lib/x402tools/x402-lottery.mjs";
import { barcodeTool } from "../_lib/x402tools/x402-barcode.mjs";
import { hashTool } from "../_lib/x402tools/x402-hash.mjs";
import { uuidGenTool } from "../_lib/x402tools/x402-uuid-gen.mjs";
import { webhookVerifyTool } from "../_lib/x402tools/x402-webhook-verify.mjs";
import { secretTokenTool } from "../_lib/x402tools/x402-secret-token.mjs";
import { list402Tool } from "../_lib/x402tools/list402.mjs";
import { dnsLookupTool } from "../_lib/x402tools/x402-dns-lookup.mjs";
import { mercatorTool } from "../_lib/x402tools/x402-mercator.mjs";
import { checkEndpointTool } from "../_lib/x402tools/x402-check-endpoint.mjs";
import { whoisTool } from "../_lib/x402tools/x402-whois.mjs";
import { translateTool } from "../_lib/x402tools/x402-translate.mjs";
import { ipGeoTool } from "../_lib/x402tools/x402-ip-geo.mjs";
import { defineTool } from "../_lib/x402tools/x402-define.mjs";
import { geocodeTool } from "../_lib/x402tools/x402-geocode.mjs";
import { jokesTool } from "../_lib/x402tools/x402-jokes.mjs";
import { quotesTool } from "../_lib/x402tools/x402-quotes.mjs";
import { covidStatsTool } from "../_lib/x402tools/x402-covid-stats.mjs";
import { fxTool } from "../_lib/x402tools/x402-fx.mjs";
import { holidaysTool } from "../_lib/x402tools/x402-holidays.mjs";
import { headerCheckTool } from "../_lib/x402tools/x402-header-check.mjs";
import { unitsTool } from "../_lib/x402tools/x402-units.mjs";
import { ogMetaTool } from "../_lib/x402tools/x402-og-meta.mjs";
import { pdfTextTool } from "../_lib/x402tools/x402-pdf-text.mjs";
import { languageTool } from "../_lib/x402tools/x402-language.mjs";
import { cronTool } from "../_lib/x402tools/x402-cron.mjs";
import { uaParseTool } from "../_lib/x402tools/x402-ua-parse.mjs";
import { diffTool } from "../_lib/x402tools/x402-diff.mjs";
import { json2csvTool } from "../_lib/x402tools/x402-json2csv.mjs";
import { readabilityTool } from "../_lib/x402tools/x402-readability.mjs";
import { htmlTextTool } from "../_lib/x402tools/x402-html-text.mjs";
import { caseTool } from "../_lib/x402tools/x402-case.mjs";
import { phoneTool } from "../_lib/x402tools/x402-phone.mjs";
import { csv2jsonTool } from "../_lib/x402tools/x402-csv2json.mjs";
import { ibanTool } from "../_lib/x402tools/x402-iban.mjs";
import { durationTool as durationConvertTool } from "../_lib/x402tools/x402-duration.mjs";
import { loanTool } from "../_lib/x402tools/x402-loan-payment.mjs";
import { invoiceCheckTool } from "../_lib/x402tools/x402-invoice-check.mjs";
import { receiptCheckTool } from "../_lib/x402tools/x402-receipt-check.mjs";
import { taxRateCheckTool } from "../_lib/x402tools/x402-tax-rate-check.mjs";
import { promptBudgetTool } from "../_lib/x402tools/x402-prompt-budget.mjs";
import { ratePlanTool } from "../_lib/x402tools/x402-rate-plan.mjs";
import { circuitBreakerTool } from "../_lib/x402tools/x402-circuit-breaker.mjs";
import { queueDepthTool } from "../_lib/x402tools/x402-queue-depth.mjs";
import { deadlineCheckTool } from "../_lib/x402tools/x402-deadline-check.mjs";
import { batchPlannerTool } from "../_lib/x402tools/x402-batch-planner.mjs";
import { cooldownJitterTool } from "../_lib/x402tools/x402-cooldown-jitter.mjs";
import { pollIntervalTool } from "../_lib/x402tools/x402-poll-interval.mjs";
import { timeoutAdvisorTool } from "../_lib/x402tools/x402-timeout-advisor.mjs";
import { retryBudgetTool } from "../_lib/x402tools/x402-retry-budget.mjs";
import { idempotencyKeyTool } from "../_lib/x402tools/x402-idempotency-key.mjs";
import { tokenEstimatorTool } from "../_lib/x402tools/x402-token-estimator.mjs";
import { contextWindowCheckTool } from "../_lib/x402tools/x402-context-window-check.mjs";
import { batchCostCompareTool } from "../_lib/x402tools/x402-batch-cost-compare.mjs";
import { webhookHealthCheckTool } from "../_lib/x402tools/x402-webhook-health-check.mjs";
import { rateLimitBudgetTool } from "../_lib/x402tools/x402-rate-limit-budget.mjs";
import { apiLatencyCreditTool } from "../_lib/x402tools/x402-api-latency-credit.mjs";
import { humanVsAgentCostTool } from "../_lib/x402tools/x402-human-vs-agent-cost.mjs";
import { freeCreditBreakevenTool } from "../_lib/x402tools/x402-free-credit-breakeven.mjs";
import { irresistibleOfferTool } from "../_lib/x402tools/x402-irresistible-offer.mjs";
import { valueLadderTool } from "../_lib/x402tools/x402-value-ladder.mjs";
import { cacPaybackTool } from "../_lib/x402tools/x402-cac-payback.mjs";
import { annualPlanPricerTool } from "../_lib/x402tools/x402-annual-plan-pricer.mjs";
import { guaranteeEconomicsTool } from "../_lib/x402tools/x402-guarantee-economics.mjs";
import { priceAnchorTool } from "../_lib/x402tools/x402-price-anchor.mjs";
import { referralLoopTool } from "../_lib/x402tools/x402-referral-loop.mjs";
import { trialConversionTool } from "../_lib/x402tools/x402-trial-conversion.mjs";
import { adBreakevenTool } from "../_lib/x402tools/x402-ad-breakeven.mjs";
import { ltvCacTool } from "../_lib/x402tools/x402-ltv-cac.mjs";
import { nrrTool } from "../_lib/x402tools/x402-nrr.mjs";
import { exitValuationTool } from "../_lib/x402tools/x402-exit-valuation.mjs";
import { runwayTool } from "../_lib/x402tools/x402-runway.mjs";
import { breakEvenUnitsTool } from "../_lib/x402tools/x402-break-even-units.mjs";
import { burnMultipleTool } from "../_lib/x402tools/x402-burn-multiple.mjs";
import { priceElasticityTool } from "../_lib/x402tools/x402-price-elasticity.mjs";
import { npsTool } from "../_lib/x402tools/x402-nps.mjs";
import { revenueChurnTool } from "../_lib/x402tools/x402-revenue-churn.mjs";
import { agentTaskCostTool } from "../_lib/x402tools/x402-agent-task-cost.mjs";
import { apiMarginTool } from "../_lib/x402tools/x402-api-margin.mjs";
import { feeErosionTool } from "../_lib/x402tools/x402-fee-erosion.mjs";
import { modelMixTool } from "../_lib/x402tools/x402-model-mix.mjs";
import { promptCacheTool } from "../_lib/x402tools/x402-prompt-cache-economics.mjs";
import { toolResponseCostTool } from "../_lib/x402tools/x402-tool-response-cost.mjs";
import { registryAuditTool } from "../_lib/x402tools/x402-tool-registry-audit.mjs";
import { retryCostTool } from "../_lib/x402tools/x402-agent-retry-cost.mjs";
import { fanoutCostTool } from "../_lib/x402tools/x402-fanout-cost.mjs";
import { sessionGrowthTool } from "../_lib/x402tools/x402-session-growth-cost.mjs";
import { duplicateWorkTool } from "../_lib/x402tools/x402-duplicate-work-tax.mjs";
import { planChurnTool } from "../_lib/x402tools/x402-plan-churn-cost.mjs";
import { loopOverrunTool } from "../_lib/x402tools/x402-loop-overrun-cost.mjs";
import { idleRunTool } from "../_lib/x402tools/x402-idle-run-cost.mjs";
import { handoffTool } from "../_lib/x402tools/x402-handoff-cost.mjs";
import { crashRedoTool } from "../_lib/x402tools/x402-crash-redo-cost.mjs";
import { memoryBloatTool } from "../_lib/x402tools/x402-memory-bloat-cost.mjs";
import { toolSchemaTool } from "../_lib/x402tools/x402-tool-schema-cost.mjs";
import { evalSuiteTool } from "../_lib/x402tools/x402-eval-suite-cost.mjs";
import { verbosityTool } from "../_lib/x402tools/x402-verbosity-cost.mjs";
import { agentOverlapTool } from "../_lib/x402tools/x402-agent-overlap-cost.mjs";
import { historyRereadTool } from "../_lib/x402tools/x402-history-reread-cost.mjs";
import { modelEscalationTool } from "../_lib/x402tools/x402-model-escalation-cost.mjs";
import { thinkingTokenTool } from "../_lib/x402tools/x402-thinking-token-tax.mjs";
import { secureRandomTool } from "../_lib/x402tools/x402-secure-random.mjs";
import { coldStartTool } from "../_lib/x402tools/x402-cold-start-cost.mjs";
import { visionTokenCostTool } from "../_lib/x402tools/x402-vision-token-cost.mjs";
import { structuredOutputTaxTool } from "../_lib/x402tools/x402-structured-output-tax.mjs";
import { audioTokenCostTool } from "../_lib/x402tools/x402-audio-token-cost.mjs";
import { eudrDeadlineTool } from "../_lib/x402tools/eudr-deadline.mjs";
import { gdprDsrClockTool } from "../_lib/x402tools/gdpr-dsr-clock.mjs";
import { rerankCostTool } from "../_lib/x402tools/x402-rerank-cost.mjs";
import { videoTokenCostTool } from "../_lib/x402tools/x402-video-token-cost.mjs";
import { modelFallbackCostTool } from "../_lib/x402tools/x402-model-fallback-cost.mjs";
import { tokenLatencyBudgetTool } from "../_lib/x402tools/x402-token-latency-budget.mjs";
import { modelSwapTradeoffTool } from "../_lib/x402tools/x402-model-swap-tradeoff.mjs";
import { agentPositionCheckTool } from "../_lib/x402tools/x402-agent-position-check.mjs";
import { agentBudgetPacingTool } from "../_lib/x402tools/x402-agent-budget-pacing.mjs";
import { authSplitFitTool } from "../_lib/x402tools/x402-auth-split-fit.mjs";
import { paytoStabilityTool } from "../_lib/x402tools/x402-payto-stability.mjs";
import { directoryCoverageTool } from "../_lib/x402tools/x402-directory-coverage.mjs";
import { delistRiskTool } from "../_lib/x402tools/x402-delist-risk.mjs";
import { priceDriftTool } from "../_lib/x402tools/x402-price-drift.mjs";
import { sellerSafetyTool } from "../_lib/x402tools/x402-seller-safety.mjs";
import { searchRankTool } from "../_lib/x402tools/x402-search-rank.mjs";
import { ontarioVisibilityTool } from "../_lib/x402tools/x402-ontario-visibility.mjs";
import { ontarioReadinessTool } from "../_lib/x402tools/x402-ontario-readiness.mjs";
import { bazaarMetadataTool } from "../_lib/x402tools/x402-bazaar-metadata.mjs";
import { priceBenchmarkTool } from "../_lib/x402tools/x402-price-benchmark.mjs";
import { paymentPolicyTool } from "../_lib/x402tools/x402-payment-policy.mjs";
import { delegationScopeTool } from "../_lib/x402tools/x402-agent-delegation-scope.mjs";
import { refundSlaTool } from "../_lib/x402tools/x402-refund-sla.mjs";
import {frictionLogTool} from "../_lib/x402tools/x402-friction-log.mjs";
import {vendorAllowlistTool} from "../_lib/x402tools/x402-vendor-allowlist.mjs";
import {delegationArcTool} from "../_lib/x402tools/x402-delegation-arc.mjs";
import {ascConformanceTool} from "../_lib/x402tools/x402-asc-conformance.mjs";
import {ascPolicyBundleTool} from "../_lib/x402tools/x402-asc-policy-bundle.mjs";
import {ucpReadinessTool} from "../_lib/x402tools/x402-ucp-readiness.mjs";
import {cfGatewayAuditTool} from "../_lib/x402tools/x402-cf-gateway-audit.mjs";
import {ap2MandateAuditTool} from "../_lib/x402tools/x402-ap2-mandate-audit.mjs";
import {acpCheckoutAuditTool} from "../_lib/x402tools/x402-acp-checkout-audit.mjs";
import {a2aAgentCardAuditTool} from "../_lib/x402tools/x402-a2a-agent-card-audit.mjs";
import {positionSizingTool} from "../_lib/x402tools/x402-position-sizing.mjs";
import {invoiceDisputeTool} from "../_lib/x402tools/x402-invoice-dispute.mjs";
import {sellerStandingTool} from "../_lib/x402tools/x402-seller-standing.mjs";
import {xrplAddressVerifyTool} from "../_lib/x402tools/x402-xrpl-address-verify.mjs";
import {xrplRailChoiceTool} from "../_lib/x402tools/x402-xrpl-rail-choice.mjs";
import {xrplDisputePackTool} from "../_lib/x402tools/x402-xrpl-dispute-pack.mjs";
import {micropayFitTool as xrplMicropayFitTool} from "../_lib/x402tools/x402-xrpl-micropay-fit.mjs";
import {trustlineCostTool as xrplTrustlineCostTool} from "../_lib/x402tools/x402-xrpl-trustline-cost.mjs";
import {uptoPlanTool} from "../_lib/x402tools/x402-upto-plan.mjs";
import {buyerConcentrationTool} from "../_lib/x402tools/x402-buyer-concentration.mjs";
import {categoryFitTool} from "../_lib/x402tools/x402-category-fit.mjs";
import {sellerQualificationTool} from "../_lib/x402tools/x402-seller-qualification.mjs";
import {volumeHygieneTool} from "../_lib/x402tools/x402-volume-hygiene.mjs";
import {supportDeflectionRoiTool} from "../_lib/x402tools/x402-support-deflection-roi.mjs";
import {cartRecoveryTool} from "../_lib/x402tools/x402-cart-abandonment-recovery.mjs";
import {docsDecayTool} from "../_lib/x402tools/x402-docs-decay-cost.mjs";
import {oncallCostTool} from "../_lib/x402tools/x402-incident-oncall-cost.mjs";
import {abtestCostTool} from "../_lib/x402tools/x402-abtest-runtime-cost.mjs";
import {reconciliationCostTool} from "../_lib/x402tools/x402-reconciliation-cost.mjs";
import {contractorVsHireTool} from "../_lib/x402tools/x402-contractor-vs-hire.mjs";
import {emailBlastRoiTool} from "../_lib/x402tools/x402-email-blast-roi.mjs";
import {spendGuardRoiTool} from "../_lib/x402tools/x402-spend-guard-roi.mjs";
import {authCostTool} from "../_lib/x402tools/x402-auth-cost-per-user.mjs";
import {payrollRunCostTool} from "../_lib/x402tools/x402-payroll-run-cost.mjs";
import {copilotDevRoiTool} from "../_lib/x402tools/x402-copilot-dev-roi.mjs";
import {canvaDesignCostTool} from "../_lib/x402tools/x402-canva-design-cost.mjs";
import {notifyChannelCostTool} from "../_lib/x402tools/x402-notify-channel-cost.mjs";
import {buildMinuteCostTool} from "../_lib/x402tools/x402-build-minute-cost.mjs";
import {dunningRecoveryRoiTool} from "../_lib/x402tools/x402-dunning-recovery-roi.mjs";
import {referralProgramRoiTool} from "../_lib/x402tools/x402-referral-program-roi.mjs";
import {loyaltyPointsLiabilityTool} from "../_lib/x402tools/x402-loyalty-points-liability.mjs";
import {shippingSlaCostTool} from "../_lib/x402tools/x402-shipping-sla-cost.mjs";
import {webinarRoiTool} from "../_lib/x402tools/x402-webinar-roi.mjs";
import {chargebackFightRoiTool} from "../_lib/x402tools/x402-chargeback-fight-roi.mjs";
import {dsoReductionRoiTool} from "../_lib/x402tools/x402-dso-reduction-roi.mjs";
import {uptimeSlaCreditTool} from "../_lib/x402tools/x402-uptime-sla-credit.mjs";
import {reorderPointCostTool} from "../_lib/x402tools/x402-reorder-point-cost.mjs";
import {affiliatePayoutAuditTool} from "../_lib/x402tools/x402-affiliate-payout-audit.mjs";
import {emailSequenceDecayTool} from "../_lib/x402tools/x402-email-sequence-decay.mjs";
import {adFatigueRotateTool} from "../_lib/x402tools/x402-ad-fatigue-rotate.mjs";
import {fbaStorageFeeTool} from "../_lib/x402tools/x402-fba-storage-fee.mjs";
import {annualDiscountFitTool} from "../_lib/x402tools/x402-annual-discount-fit.mjs";
import {freemiumMarginTool} from "../_lib/x402tools/x402-freemium-margin.mjs";
import {coldEmailWarmupTool} from "../_lib/x402tools/x402-cold-email-warmup.mjs";
import {cancelFlowSaveRateTool} from "../_lib/x402tools/x402-cancel-flow-save-rate.mjs";
import {podcastSponsorRoiTool} from "../_lib/x402tools/x402-podcast-sponsor-roi.mjs";
import {appStoreTaxFitTool} from "../_lib/x402tools/x402-app-store-tax-fit.mjs";
import {influencerSeedingRoiTool} from "../_lib/x402tools/x402-influencer-seeding-roi.mjs";
import {salesCallNoShowCostTool} from "../_lib/x402tools/x402-sales-call-no-show-cost.mjs";
import {seoContentDecayCostTool} from "../_lib/x402tools/x402-seo-content-decay-cost.mjs";
import {subscriptionPauseFitTool} from "../_lib/x402tools/x402-subscription-pause-fit.mjs";
import {churnPredictionPaybackTool} from "../_lib/x402tools/x402-churn-prediction-payback.mjs";
import {reviewResponseRoiTool} from "../_lib/x402tools/x402-review-response-roi.mjs";
import {emailDeliverabilityCostTool} from "../_lib/x402tools/x402-email-deliverability-cost.mjs";
import {channelPaybackFitTool} from "../_lib/x402tools/x402-channel-payback-fit.mjs";
import {priceIncreaseFitTool} from "../_lib/x402tools/x402-price-increase-fit.mjs";
import {trialLengthFitTool} from "../_lib/x402tools/x402-trial-length-fit.mjs";
import {onboardingTtvCostTool} from "../_lib/x402tools/x402-onboarding-ttv-cost.mjs";
import {landingPageAbandonmentCostTool} from "../_lib/x402tools/x402-landing-page-abandonment-cost.mjs";
import {reviewIncentiveFitTool} from "../_lib/x402tools/x402-review-incentive-fit.mjs";
import {pricingPageTeardownCostTool} from "../_lib/x402tools/x402-pricing-page-teardown-cost.mjs";
import {supportSlaFitTool} from "../_lib/x402tools/x402-support-sla-fit.mjs";
import {communityMrrCostTool} from "../_lib/x402tools/x402-community-mrr-cost.mjs";
import {leadResponseTimeCostTool} from "../_lib/x402tools/x402-lead-response-time-cost.mjs";
import {usageBasedPricingFitTool} from "../_lib/x402tools/x402-usage-based-pricing-fit.mjs";
import {invoiceLateFeeFitTool} from "../_lib/x402tools/x402-invoice-late-fee-fit.mjs";
import {csatRoiFitTool} from "../_lib/x402tools/x402-csat-roi-fit.mjs";
import {exitIntentPopupFitTool} from "../_lib/x402tools/x402-exit-intent-popup-fit.mjs";
import {emailSegmentRoiFitTool} from "../_lib/x402tools/x402-email-segment-roi-fit.mjs";
import {referralProgramFitTool} from "../_lib/x402tools/x402-referral-program-fit.mjs";
import {affiliateCommissionFitTool} from "../_lib/x402tools/x402-affiliate-commission-fit.mjs";
import {loyaltyPointsFitTool} from "../_lib/x402tools/x402-loyalty-points-fit.mjs";
import {freeShippingThresholdFitTool} from "../_lib/x402tools/x402-free-shipping-threshold-fit.mjs";
import {meetingCostTool} from "../_lib/x402tools/x402-meeting-cost.mjs";
import {notificationPriorityTool} from "../_lib/x402tools/x402-notification-priority.mjs";
import {workflowPricingTool} from "../_lib/x402tools/x402-workflow-pricing.mjs";
import {sigSlaTool as signatureSlaTool} from "../_lib/x402tools/x402-signature-sla.mjs";
import {taskQueueCostTool} from "../_lib/x402tools/x402-task-queue-cost.mjs";
import {crmFollowupRoiTool} from "../_lib/x402tools/x402-crm-followup-roi.mjs";
import {subscriptionHealthTool} from "../_lib/x402tools/x402-subscription-health.mjs";
import {agentUnitEconomicsTool} from "../_lib/x402tools/x402-agent-unit-economics.mjs";
import {delegationCapTool} from "../_lib/x402tools/x402-delegation-cap.mjs";
import {actionLogChainTool} from "../_lib/x402tools/x402-action-log-chain.mjs";
import {keylessRoiTool} from "../_lib/x402tools/x402-keyless-roi.mjs";
import {earnReadinessTool} from "../_lib/x402tools/x402-earn-readiness.mjs";
import {toolReputationTool} from "../_lib/x402tools/x402-tool-reputation.mjs";
import {marginalValueTool} from "../_lib/x402tools/x402-marginal-value.mjs";
import {vendorCompareTool} from "../_lib/x402tools/x402-vendor-compare.mjs";
import {paymentMethodsManifestTool} from "../_lib/x402tools/x402-payment-methods-manifest.mjs";
import {meteredSessionTool} from "../_lib/x402tools/x402-metered-session.mjs";
import {liabilityTermsTool} from "../_lib/x402tools/x402-liability-terms.mjs";
import {disputeLogSpecTool} from "../_lib/x402tools/x402-dispute-log-spec.mjs";
import {chargebackRiskTool} from "../_lib/x402tools/x402-chargeback-risk.mjs";
import {sellerPayerStatsTool} from "../_lib/x402tools/x402-seller-payer-stats.mjs";
import {jurisdictionCheckTool} from "../_lib/x402tools/x402-jurisdiction-check.mjs";
import {insuranceFitTool} from "../_lib/x402tools/x402-insurance-fit.mjs";
import {auditLogSpecTool} from "../_lib/x402tools/x402-audit-log-spec.mjs";
import {reviewFeedTool} from "../_lib/x402tools/x402-review-feed.mjs";
import {firstTxFlagTool} from "../_lib/x402tools/x402-first-tx-flag.mjs";
import {paymentHoldTool} from "../_lib/x402tools/x402-payment-hold.mjs";
import {conditionalSettlementTool} from "../_lib/x402tools/x402-conditional-settlement.mjs";
import {sellerIdentityTool} from "../_lib/x402tools/x402-seller-identity.mjs";
import {payerAttestationTool} from "../_lib/x402tools/x402-payer-attestation.mjs";
import {proofOfAgencyTool} from "../_lib/x402tools/x402-proof-of-agency.mjs";
import { protocolCoverageTool } from "../_lib/x402tools/x402-protocol-coverage.mjs";
import { canIPayTool } from "../_lib/x402tools/x402-can-i-pay.mjs";
import { agentFleetBudgetTool } from "../_lib/x402tools/x402-agent-fleet-budget.mjs";
import { agentTrustLadderTool } from "../_lib/x402tools/x402-agent-trust-ladder.mjs";
import { agentMarketShareTool } from "../_lib/x402tools/x402-agent-market-share.mjs";
import { accountantLoopTool } from "../_lib/x402tools/x402-agent-accountant-loop.mjs";
import { agentAgeCheckTool } from "../_lib/x402tools/x402-agent-age-check.mjs";
import { registryNoiseIndexTool } from "../_lib/x402tools/x402-registry-noise-index.mjs";
import { payeeBindingCheckTool } from "../_lib/x402tools/x402-payee-binding-check.mjs";
import { lifecycleAuditTool } from "../_lib/x402tools/x402-lifecycle-audit.mjs";
import { lnbtcReadinessTool } from "../_lib/x402tools/x402-lnbtc-readiness.mjs";
import { splitsValidatorTool } from "../_lib/x402tools/x402-splits-validator.mjs";
import { chainPriceFitTool } from "../_lib/x402tools/x402-chain-price-fit.mjs";
import { piiRedactTool } from "../_lib/x402tools/x402-pii-redact.mjs";
import { agentReadinessTool } from "../_lib/x402tools/x402-agent-readiness.mjs";
import { payerQualityAuditTool } from "../_lib/x402tools/x402-payer-quality-audit.mjs";
import { foundationReadinessTool } from "../_lib/x402tools/x402-foundation-readiness.mjs";
import { mgReadinessTool } from "../_lib/x402tools/x402-monetization-gateway-readiness.mjs";
import { mcpListingCheckTool } from "../_lib/x402tools/x402-mcp-listing-check.mjs";
import { priceIntelTool } from "../_lib/x402tools/x402-price-intel.mjs";
import { slaCheckTool } from "../_lib/x402tools/x402-sla-check.mjs";
import { testBuyReadinessTool } from "../_lib/x402tools/x402-test-buy-readiness.mjs";
import { quoteStabilityCheckTool } from "../_lib/x402tools/x402-quote-stability-check.mjs";
import { overchargeGuardTool } from "../_lib/x402tools/x402-overcharge-guard.mjs";
import { buyerConformanceSuiteTool } from "../_lib/x402tools/x402-buyer-conformance-suite.mjs";
import { organicBarCheckTool } from "../_lib/x402tools/x402-organic-bar-check.mjs";
import { organicProgressTrackerTool } from "../_lib/x402tools/x402-organic-progress-tracker.mjs";
import { promotedPlacementFitTool } from "../_lib/x402tools/x402-promoted-placement-fit.mjs";
import { retentionBarCheckTool } from "../_lib/x402tools/x402-retention-bar-check.mjs";
import { agentCredentialExposureTool } from "../_lib/x402tools/x402-agent-credential-exposure.mjs";
import { deliveryProofTool } from "../_lib/x402tools/x402-delivery-proof.mjs";
import { disputePackTool } from "../_lib/x402tools/x402-dispute-pack.mjs";
import { splitNetTool } from "../_lib/x402tools/x402-split-net.mjs";
import { catalogGatewayTool } from "./index.mjs";
import { discoveryFilesTool } from "../_lib/x402tools/x402-discovery-files.mjs";
import { waitStrategyTool } from "../_lib/x402tools/x402-wait-strategy-cost.mjs";
import { quoteTimeoutTool } from "../_lib/x402tools/x402-quote-timeout-check.mjs";
import { priceBandFitTool } from "../_lib/x402tools/x402-price-band-fit.mjs";
import { descriptionQualityTool } from "../_lib/x402tools/x402-description-quality.mjs";
import { railFitTool } from "../_lib/x402tools/x402-rail-fit.mjs";
import { uptoFitTool } from "../_lib/x402tools/x402-upto-fit.mjs";
import { clearingFitTool } from "../_lib/x402tools/x402-clearing-fit.mjs";
import { batchSettleFitTool } from "../_lib/x402tools/x402-batch-settle-fit.mjs";
import { escrowSessionFitTool } from "../_lib/x402tools/x402-escrow-session-fit.mjs";
import { settleScheduleFitTool } from "../_lib/x402tools/x402-settle-schedule-fit.mjs";
import { refundBufferFitTool } from "../_lib/x402tools/x402-refund-buffer-fit.mjs";
import { mppFitTool } from "../_lib/x402tools/x402-mpp-fit.mjs";
import { uptimeSlaCalculatorTool } from "../_lib/x402tools/x402-uptime-sla-calculator.mjs";
import { mdLinksTool } from "../_lib/x402tools/x402-md-links.mjs";
import { embedBillTool } from "../_lib/x402tools/x402-embed-bill.mjs";
import { observabilityCostTool } from "../_lib/x402tools/x402-observability-cost.mjs";
import { errorBudgetCostTool } from "../_lib/x402tools/x402-error-budget-cost.mjs";
import { agentComplianceCostTool } from "../_lib/x402tools/x402-agent-compliance-cost.mjs";
import { emailCampaignCostTool } from "../_lib/x402tools/x402-agent-email-campaign-cost.mjs";
import { warehouseScanCostTool } from "../_lib/x402tools/x402-warehouse-scan-cost.mjs";
import { localizationCostTool } from "../_lib/x402tools/x402-agent-localization-cost.mjs";
import { featureFlagCostTool } from "../_lib/x402tools/x402-feature-flag-cost.mjs";
import { vectorSearchCostTool } from "../_lib/x402tools/x402-vector-search-cost.mjs";
import { agentContractCostTool } from "../_lib/x402tools/x402-agent-contract-cost.mjs";
import { callMinutesCostTool } from "../_lib/x402tools/x402-agent-call-minutes-cost.mjs";
import { dataLabelingCostTool } from "../_lib/x402tools/x402-agent-data-labeling-cost.mjs";
import { ciMinutesCostTool } from "../_lib/x402tools/x402-agent-ci-minutes-cost.mjs";
import { schedulingCostTool } from "../_lib/x402tools/x402-agent-scheduling-cost.mjs";
import { copyQaCostTool } from "../_lib/x402tools/x402-agent-copyqa-cost.mjs";
import { egressCostTool } from "../_lib/x402tools/x402-agent-egress-cost.mjs";
import { secretsCostTool } from "../_lib/x402tools/x402-agent-secrets-cost.mjs";
import { formBuilderCostTool } from "../_lib/x402tools/x402-agent-form-builder-cost.mjs";
import { knowledgeBaseCostTool } from "../_lib/x402tools/x402-agent-kb-cost.mjs";
import { helpdeskCostTool } from "../_lib/x402tools/x402-agent-helpdesk-cost.mjs";
import { backupCostTool } from "../_lib/x402tools/x402-agent-backup-cost.mjs";
import { statusPageCostTool } from "../_lib/x402tools/x402-agent-status-page-cost.mjs";
import { smsCostTool } from "../_lib/x402tools/x402-agent-sms-cost.mjs";
import { transcriptionCostTool } from "../_lib/x402tools/x402-agent-transcription-cost.mjs";
import { mapsCostTool } from "../_lib/x402tools/x402-agent-maps-cost.mjs";
import { scraperCostTool } from "../_lib/x402tools/x402-agent-scraper-cost.mjs";
import { accountingCostTool } from "../_lib/x402tools/x402-agent-accounting-cost.mjs";
import { adspendCostTool } from "../_lib/x402tools/x402-agent-adspend-cost.mjs";
import { crmCostTool } from "../_lib/x402tools/x402-agent-crm-cost.mjs";
import { supportResolutionCostTool } from "../_lib/x402tools/x402-agent-support-resolution-cost.mjs";
import { timeTrackingCostTool } from "../_lib/x402tools/x402-agent-time-tracking-cost.mjs";
import { seoToolsCostTool } from "../_lib/x402tools/x402-agent-seo-tools-cost.mjs";
import { olapCostTool } from "../_lib/x402tools/x402-agent-olap-cost.mjs";
import { storageCostTool } from "../_lib/x402tools/x402-agent-storage-cost.mjs";
import { surveyCostTool } from "../_lib/x402tools/x402-agent-survey-cost.mjs";
import { webinarCostTool } from "../_lib/x402tools/x402-agent-webinar-cost.mjs";
import { recruitingCostTool } from "../_lib/x402tools/x402-agent-recruiting-cost.mjs";
import { workspaceCostTool } from "../_lib/x402tools/x402-agent-workspace-cost.mjs";
import { translationCostTool } from "../_lib/x402tools/x402-agent-translation-cost.mjs";
import { standupCostTool } from "../_lib/x402tools/x402-agent-standup-cost.mjs";
import { kycCostTool } from "../_lib/x402tools/x402-agent-kyc-cost.mjs";
import { backgroundCheckCostTool } from "../_lib/x402tools/x402-agent-background-check-cost.mjs";
import { stockPhotosCostTool } from "../_lib/x402tools/x402-agent-stock-photos-cost.mjs";
import { renderCostTool } from "../_lib/x402tools/x402-agent-render-cost.mjs";
import { proxyCostTool } from "../_lib/x402tools/x402-agent-proxy-cost.mjs";
import { captchaCostTool } from "../_lib/x402tools/x402-agent-captcha-cost.mjs";
import { voipCostTool } from "../_lib/x402tools/x402-agent-voip-cost.mjs";
import { bugBountyCostTool } from "../_lib/x402tools/x402-agent-bug-bounty-cost.mjs";
import { jobBoardCostTool } from "../_lib/x402tools/x402-agent-job-board-cost.mjs";
import { conferenceCostTool } from "../_lib/x402tools/x402-agent-conference-cost.mjs";
import { ecommerceCostTool } from "../_lib/x402tools/x402-agent-ecommerce-cost.mjs";
import { legalCostTool } from "../_lib/x402tools/x402-agent-legal-cost.mjs";
import { lmsCostTool } from "../_lib/x402tools/x402-agent-lms-cost.mjs";
import { plagiarismCostTool } from "../_lib/x402tools/x402-agent-plagiarism-cost.mjs";
import { whiteboardCostTool } from "../_lib/x402tools/x402-agent-whiteboard-cost.mjs";
import { passwordManagerCostTool } from "../_lib/x402tools/x402-agent-password-manager-cost.mjs";
import { webhostingCostTool } from "../_lib/x402tools/x402-agent-webhosting-cost.mjs";
import { slackCostTool } from "../_lib/x402tools/x402-agent-slack-cost.mjs";
import { stripeCostTool } from "../_lib/x402tools/x402-agent-stripe-cost.mjs";
import { cloudflareCostTool } from "../_lib/x402tools/x402-agent-cloudflare-cost.mjs";
import { apiGatewayCostTool } from "../_lib/x402tools/x402-agent-api-gateway-cost.mjs";
import { lambdaCostTool } from "../_lib/x402tools/x402-agent-lambda-cost.mjs";
import { bookingNoShowTool } from "../_lib/x402tools/x402-agent-booking-noshow-cost.mjs";
import { retoolCostTool } from "../_lib/x402tools/x402-agent-retool-cost.mjs";
import { sessionReplayCostTool as agentSessionReplayCostTool } from "../_lib/x402tools/x402-agent-session-replay-cost.mjs";
import { pmSeatCostTool } from "../_lib/x402tools/x402-agent-pm-seat-cost.mjs";
import { airtableCostTool } from "../_lib/x402tools/x402-agent-airtable-cost.mjs";
import { notionCostTool } from "../_lib/x402tools/x402-agent-notion-cost.mjs";
import { analyticsCostTool } from "../_lib/x402tools/x402-agent-analytics-cost.mjs";
import { newsletterCostTool } from "../_lib/x402tools/x402-agent-newsletter-cost.mjs";
import { databaseCostTool } from "../_lib/x402tools/x402-agent-database-cost.mjs";
import { llmSpendCostTool } from "../_lib/x402tools/x402-agent-llm-spend-cost.mjs";
import { mppChannelCostTool } from "../_lib/x402tools/x402-agent-mpp-channel-cost.mjs";
import { priceFloorTool } from "../_lib/x402tools/x402-micropayments-price-floor.mjs";
import { chainCoverageTool } from "../_lib/x402tools/x402-chain-coverage-cost.mjs";
import { approvalLagTool } from "../_lib/x402tools/x402-agent-approval-lag-cost.mjs";
import { payerRiskTool } from "../_lib/x402tools/x402-payer-risk-cost.mjs";
import { webBotAuthTool } from "../_lib/x402tools/x402-agent-web-bot-auth-cost.mjs";
import { figmaSeatCostTool } from "../_lib/x402tools/x402-figma-seat-cost.mjs";
import { searchApiCostTool } from "../_lib/x402tools/x402-search-api-cost.mjs";
import { imageCdnCostTool } from "../_lib/x402tools/x402-image-cdn-cost.mjs";
import { realtimeConnectionsCostTool } from "../_lib/x402tools/x402-realtime-connections-cost.mjs";
import { headlessCmsCostTool } from "../_lib/x402tools/x402-headless-cms-cost.mjs";
import { cdpEventCostTool } from "../_lib/x402tools/x402-cdp-event-cost.mjs";
import { sessionReplayCostTool } from "../_lib/x402tools/x402-session-replay-cost.mjs";
import { asyncVideoCostTool } from "../_lib/x402tools/x402-async-video-cost.mjs";
import { rankTrackingCostTool } from "../_lib/x402tools/x402-rank-tracking-cost.mjs";
import { startupSignalLookupTool } from "../_lib/x402tools/x402-startup-signal-lookup.mjs";
import { churnSanityCheckTool } from "../_lib/x402tools/x402-churn-sanity-check.mjs";
import { sandboxFitTool } from "../_lib/x402tools/x402-sandbox-fit.mjs";
import { imageGenCostTool } from "../_lib/x402tools/x402-image-gen-cost.mjs";
import { ttsCostTool } from "../_lib/x402tools/x402-tts-cost.mjs";
import { videoGenCostTool } from "../_lib/x402tools/x402-video-gen-cost.mjs";
import { lifetimeDealFitTool } from "../_lib/x402tools/x402-lifetime-deal-fit.mjs";
import { bankLinkCostTool } from "../_lib/x402tools/x402-bank-link-cost.mjs";
import { browserAgentCostTool } from "../_lib/x402tools/x402-browser-agent-cost.mjs";
import { ocrCostTool } from "../_lib/x402tools/x402-ocr-cost.mjs";
import { sslCertCostTool } from "../_lib/x402tools/x402-ssl-cert-cost.mjs";
import { cohortMrrForecastTool } from "../_lib/x402tools/x402-cohort-mrr-forecast.mjs";
import { machinePaywallFitTool } from "../_lib/x402tools/x402-machine-paywall-fit.mjs";
import { agentAutonomyFitTool } from "../_lib/x402tools/x402-agent-autonomy-fit.mjs";
import { agentPermissionFitTool } from "../_lib/x402tools/x402-agent-permission-fit.mjs";
import { agentOrchestrationCostTool } from "../_lib/x402tools/x402-agent-orchestration-cost.mjs";
import { agentSpendCapFitTool } from "../_lib/x402tools/x402-agent-spend-cap-fit.mjs";
import { agentTokenVaultFitTool } from "../_lib/x402tools/x402-agent-token-vault-fit.mjs";
import { instantSettlementValueTool } from "../_lib/x402tools/x402-instant-settlement-value.mjs";
import { agentAuditTrailFitTool } from "../_lib/x402tools/x402-agent-audit-trail-fit.mjs";
import { browserFleetHostingFitTool } from "../_lib/x402tools/x402-browser-fleet-hosting-fit.mjs";
import { toolPaywallFitTool } from "../_lib/x402tools/x402-tool-paywall-fit.mjs";
import { agentModelRouterFitTool } from "../_lib/x402tools/x402-agent-model-router-fit.mjs";
import { dataLicensingFitTool } from "../_lib/x402tools/x402-data-licensing-fit.mjs";
import { agentLiabilityFitTool } from "../_lib/x402tools/x402-agent-liability-fit.mjs";
import { agentMarketplaceFitTool } from "../_lib/x402tools/x402-agent-marketplace-fit.mjs";
import { netTermsVsInstantFitTool } from "../_lib/x402tools/x402-net-terms-vs-instant-fit.mjs";
import { guidedOnboardingFitTool } from "../_lib/x402tools/x402-guided-onboarding-fit.mjs";
import { clearingReadinessTool } from "../_lib/x402tools/x402-clearing-readiness.mjs";
import { kyaTierFitTool } from "../_lib/x402tools/x402-kya-tier-fit.mjs";
import { regionalRailFitTool } from "../_lib/x402tools/x402-regional-rail-fit.mjs";
import { x402ChainFitTool } from "../_lib/x402tools/x402-chain-fit.mjs";
import { x402FunnelGapTool } from "../_lib/x402tools/x402-funnel-gap.mjs";
import { x402WorkspaceMcpQuotaFitTool } from "../_lib/x402tools/x402-workspace-mcp-quota-fit.mjs";
import { x402PriceCapFitTool } from "../_lib/x402tools/x402-price-cap-fit.mjs";
import { x402SettlementSurvivalTool } from "../_lib/x402tools/x402-settlement-survival.mjs";
import { x402ShibariumRailFitTool } from "../_lib/x402tools/x402-shibarium-rail-fit.mjs";
import { x402PayerQualityClassifierTool } from "../_lib/x402tools/x402-payer-quality-classifier.mjs";
import { x402XdcRailFitTool } from "../_lib/x402tools/x402-xdc-rail-fit.mjs";
import { x402SuiRailFitTool } from "../_lib/x402tools/x402-sui-rail-fit.mjs";
import { x402AgenticCheckoutFitTool } from "../_lib/x402tools/x402-agentic-checkout-fit.mjs";
import { x402PriceAnchorFitTool } from "../_lib/x402tools/x402-price-anchor-fit.mjs";
import { x402PriceTestFitTool } from "../_lib/x402tools/x402-price-test-fit.mjs";
import { x402DirectoryListingRoiTool } from "../_lib/x402tools/x402-directory-listing-roi.mjs";
import { x402AgentBudgetPlannerTool } from "../_lib/x402tools/x402-agent-budget-planner.mjs";
import { x402PersonalAgentOptTool } from "../_lib/x402tools/x402-personal-agent-opt.mjs";
import { x402TronUsdtFitTool } from "../_lib/x402tools/x402-tron-usdt-fit.mjs";
import { x402RealVolumeAuditTool } from "../_lib/x402tools/x402-real-volume-audit.mjs";
import { x402ShoppingAgentPricingTool } from "../_lib/x402tools/x402-shopping-agent-pricing.mjs";
import { x402SkillSupplyChainAuditTool } from "../_lib/x402tools/x402-skill-supply-chain-audit.mjs";
import { x402ThreeDCommerceFitTool } from "../_lib/x402tools/x402-3d-commerce-fit.mjs";
import { x402FreeCompetitorFitTool } from "../_lib/x402tools/x402-free-competitor-fit.mjs";
import { x402PromoAgentExposureTool } from "../_lib/x402tools/x402-promo-agent-exposure.mjs";
import { x402OfferSurfaceFitTool } from "../_lib/x402tools/x402-offer-surface-fit.mjs";
import { x402ChatCommerceFitTool } from "../_lib/x402tools/x402-chat-commerce-fit.mjs";
import { x402BillingSemanticsFitTool } from "../_lib/x402tools/x402-billing-semantics-fit.mjs";
import { x402UndercutResponseFitTool } from "../_lib/x402tools/x402-undercut-response-fit.mjs";
import { x402StorefrontVsDomainFitTool } from "../_lib/x402tools/x402-storefront-vs-domain-fit.mjs";
import { x402StorefrontBuyableAuditTool } from "../_lib/x402tools/x402-storefront-buyable-audit.mjs";
import { x402StaqWalletFitTool } from "../_lib/x402tools/x402-staq-wallet-fit.mjs";
import { x402SuiVaultFitTool } from "../_lib/x402tools/x402-sui-vault-fit.mjs";
import { x402CheckoutSurvivalTool } from "../_lib/x402tools/x402-agent-checkout-survival.mjs";
import { x402CatalogShortlistTool } from "../_lib/x402tools/x402-catalog-shortlist.mjs";
import { cardVsProtocolFitTool } from "../_lib/x402tools/x402-card-vs-protocol-fit.mjs";
import { payoutThresholdTimingTool } from "../_lib/x402tools/x402-payout-threshold-timing.mjs";
import { walletFundFitTool } from "../_lib/x402tools/x402-wallet-fund-fit.mjs";
import { aiActDisclosureFitTool } from "../_lib/x402tools/x402-ai-act-disclosure-fit.mjs";
import { sellerProtectionFitTool } from "../_lib/x402tools/x402-seller-protection-fit.mjs";
import { agentPartnerConversionFitTool } from "../_lib/x402tools/x402-agent-partner-conversion-fit.mjs";
import { splitPayoutFitTool } from "../_lib/x402tools/x402-split-payout-fit.mjs";
import { sellerTractionBenchmarkTool } from "../_lib/x402tools/x402-seller-traction-benchmark.mjs";
import { bundlePayeeClearanceTool } from "../_lib/x402tools/bundle-payee-clearance.mjs";
import { agentPayeeChecksTool } from "../_lib/x402tools/agent-payee-checks.mjs";
import { bundleVendorOnboardingTool } from "../_lib/x402tools/bundle-vendor-onboarding.mjs";
import { bundleX402SellerAuditTool } from "../_lib/x402tools/bundle-x402-seller-audit.mjs";
import { counterpartyDossierTool } from "../_lib/x402tools/counterparty-dossier.mjs";
import { venueStatusTool, serveVenueStatusPreview } from "../_lib/x402tools/venue-status.mjs";
import { storeBuyCheckTool, serveStoreBuyCheckPreview } from "../_lib/x402tools/store-buy-check.mjs";
import { payGuardTool, servePayGuardPreview } from "../_lib/x402tools/pay-guard.mjs";
import { sellerLaunchCheckTool, serveSellerLaunchCheckPreview } from "../_lib/x402tools/seller-launch-check.mjs";
import { serveGenericPreview } from "../_lib/x402tools/preview.mjs";
// bundle-cache invalidation marker: 2026-12-16 preview-contract pass
import { handleHealth, handleStats } from "../_lib/health-stats.mjs";
import { extractBloodtypesTool } from "../_lib/x402tools/x402-extract-bloodtypes.mjs";
import { extractImeisTool } from "../_lib/x402tools/x402-extract-imeis.mjs";
import { extractPluscodesTool } from "../_lib/x402tools/x402-extract-pluscodes.mjs";
import { extractShoesizesTool } from "../_lib/x402tools/x402-extract-shoesizes.mjs";
import { extractVinsTool } from "../_lib/x402tools/x402-extract-vins.mjs";
import { morseCodeTool } from "../_lib/x402tools/x402-morse-code.mjs";
import { SAAS1000_TOOLS } from "../_lib/x402tools/saas-1000.mjs";
import { PROFITABLE_ANALOG_TOOLS } from "../_lib/x402tools/profitable-analogs.mjs";

export const TOOLS = {
  preflight: preflightTool,
  "package-guard": packageGuardTool,
  "store-policy": storePolicyTool,
  "domain-trust": domainTrustTool,
  "email-check": emailCheckTool,
  "injection-screen": injectionScreenTool,
  "page-read": pageReadTool,
  "token-safety": tokenSafetyTool,
  "vat-check": vatCheckTool,
  "eudr-scope-check": eudrScopeCheckTool,
  "shopify-tax-filing-check": shopifyTaxFilingCheckTool,
  "fx-rate": fxRateTool,
  "x402-startup-signal-lookup": startupSignalLookupTool,
  "x402-churn-sanity-check": churnSanityCheckTool,
  "trust-check": endpointTrustTool,
  "sanctions-screen": sanctionsScreenTool,
  "tx-guard": txGuardTool,
  "iban-check": ibanCheckTool,
  "sign-or-stop": signOrStopTool,
  "source-search": sourceSearchTool,
  "csv-preflight": csvPreflightTool,
  "mydata-precheck": mydataPrecheckTool,
  "vendor-legal-audit": vendorLegalAuditTool,
  "company-enrich": companyEnrichTool,
  "web-search": webSearchTool,
  weather: weatherTool,
  "rtl-fix": rtlFixTool,
  "uk-officers-psc": ukOfficersPscTool,
  "email-send": emailSendTool,
  "grants-search": grantsSearchTool,
  "crypto-price": cryptoPriceTool,
  "weather-forecast": weatherForecastTool,
  "funding-rates": fundingRatesTool,
  "polymarket-odds": polymarketOddsTool,
  "stock-quote": stockQuoteTool,
  "gas-fees": gasFeesTool,
  "x402-gas-verdict": gasVerdictTool,
  "near-rail-fit": nearRailFitTool,
  "x402-method-fit": methodFitTool,
  "x402-spec-drift": specDriftTool,
  "x402-facilitator-outage-cost": outageCostTool,
  "x402-identity-binding": identityBindingTool,
  "x402-yaml-json": yamlJsonTool,
  "x402-xml-json": xmlJsonTool,
  "x402-json-flatten": jsonFlattenTool,
  "x402-locale-number": localeNumberTool,
  "x402-jsonpath": jsonPathTool,
  "x402-github-repo-stats": githubRepoStatsTool,
  "x402-aws-fiat-verdict": awsFiatVerdictTool,
  "x402-email-dns-verdict": emailDnsVerdictTool,
  "x402-ssl-expiry-verdict": sslExpiryVerdictTool,
  "x402-llms-txt-verdict": llmsTxtVerdictTool,
  "dependency-trust-verdict": dependencyTrustVerdictTool,
  "agent-job-audit": agentJobAuditTool,
  "x402-readiness-verdict": readinessVerdictTool,
  "x402-refund-promise-verdict": refundPromiseVerdictTool,
  "x402-trade-verdict": tradeVerdictTool,
  "trending-coins": trendingCoinsTool,
  "crypto-news": cryptoNewsTool,
  "swap-quote": swapQuoteTool,
  "ens-lookup": ensLookupTool,
  "defi-yields": defiYieldsTool,
  "wallet-balance": walletBalanceTool,
  "base-tx": baseTxTool,
  "erc20-allowance": erc20AllowanceTool,
  "stablecoin-peg": stablecoinPegTool,
  "payment-qr": paymentQrTool,
  "sig-verify": sigVerifyTool,
  "bridge-quote": bridgeQuoteTool,
  "wallet-multicall": walletMulticallTool,
  "crypto-history": cryptoHistoryTool,
  "invoice-usdc": invoiceUsdcTool,
  "portfolio-value": portfolioValueTool,
  "payment-proof": paymentProofTool,
  "gas-cost-estimate": gasCostEstimateTool,
  "x402-price-bench": priceBenchTool,
  "x402-price-forge": priceForgeTool,
  "x402-bill-audit": billAuditTool,
  "x402-seller-score": sellerScoreTool,
  "x402-seller-health": sellerHealthTool,
  "x402-tool-finder": toolFinderTool,
  "x402-niche-scanner": nicheScannerTool,
  "x402-scout-snapshot": scoutSnapshotTool,
  "x402-buy-advisor": buyAdvisorTool,
  "x402-seller-compare": sellerCompareTool,
  "x402-catalog-stats": catalogStatsTool,
  "x402-spend-forecast": spendForecastTool,
  "x402-latency-probe": latencyProbeTool,
  "x402-bulk-quote": bulkQuoteTool,
  "x402-manifest-forge": manifestForgeTool,
  "x402-facilitator-check": facilitatorCheckTool,
  "x402-sla-probe": slaProbeTool,
  "x402-manifest-diff": manifestDiffTool,
  "x402-compat-check": compatCheckTool,
  "usdc-deliverability-check": usdcDeliverabilityTool,
  "bill-integrity-check": billIntegrityTool,
  "claim-verdict": claimVerdictTool,
  "tech-stack-detect": techStackDetectTool,
  "sec-edgar-filings": secEdgarFilingsTool,
  "geo-ai-visibility-audit": geoAiVisibilityAuditTool,
  "company-dossier": companyDossierTool,
  "agent-pay-guard": agentPayGuardTool,
  "base-token-verdict": baseTokenVerdictTool,
  "web-page-markdown": webPageMarkdownTool,
  "defi-market-intel": defiMarketIntelTool,
  "domain-intel-full": domainIntelFullTool,
  "x402-tx-audit": txAuditTool,
  "x402-price-check": priceCheckTool,
  "x402-spend-scan": spendScanTool,
  "x402-revenue-scan": revenueScanTool,
  "x402-price-rank": priceRankTool,
  "x402-market-pulse": marketPulseTool,
  "x402-settle-verify": settleVerifyTool,
  "x402-receipt-verdict": receiptVerdictTool,
  "x402-seller-dashboard": sellerDashboardTool,
  "x402-bulk-probe": bulkProbeTool,
  "x402-token-snapshot": tokenSnapshotTool,
  "x402-token-compare": tokenCompareTool,
  "x402-token-range": tokenRangeTool,
  "x402-token-volatility": tokenVolatilityTool,
  "x402-niche-audit": nicheAuditTool,
  "x402-listing-quality": listingQualityTool,
  "x402-color-contrast": colorContrastTool,
  "x402-utm-builder": utmBuilderTool,
  "x402-pay-decode": payDecodeTool,
  "x402-md-table": mdTableTool,
  "x402-html-escape": htmlEscapeTool,
  "x402-duration-format": durationTool,
  "x402-mac-info": macInfoTool,
  "x402-jwt-decode": jwtDecodeTool,
  "x402-filename-clean": filenameCleanTool,
  "x402-percent": percentTool,
  "x402-geo-distance": geoDistanceTool,
  "x402-grammar-count": grammarCountTool,
  "x402-date-math": dateMathTool,
  "x402-card-validate": cardValidateTool,
  "x402-toml-json": tomlJsonTool,
  "x402-list-format": listFormatTool,
  "x402-text-wrap": textWrapTool,
  "x402-text-stats": textStatsTool,
  "x402-rot-shift": rotShiftTool,
  "x402-text-extract": textExtractTool,
  "x402-byte-size": byteSizeTool,
  "x402-url-parse": urlParseTool,
  "x402-sentences": sentencesTool,
  "x402-word-frequency": wordFrequencyTool,
  "x402-text-case": textCaseTool,
  "x402-csv-transpose": csvTransposeTool,
  "x402-strip-html": stripHtmlTool,
  "x402-time-ago": timeAgoTool,
  "x402-num-abbreviate": numAbbreviateTool,
  "x402-sort-lines": sortLinesTool,
  "x402-line-numbers": lineNumbersTool,
  "x402-url-encode": urlEncodeTool,
  "x402-ini-json": iniJsonTool,
  "x402-plist-json": plistJsonTool,
  "x402-env-parse": envParseTool,
  "x402-timestamp-convert": timestampConvertTool,
  "x402-soundex": soundexTool,
  "x402-reading-time": readingTimeTool,
  "x402-extract-emails": extractEmailsTool,
  "x402-color-convert": colorConvertTool,
  "x402-password-strength": passwordStrengthTool,
  "x402-extract-phones": extractPhonesTool,
  "x402-extract-domains": extractDomainsTool,
  "x402-parse-name": parseNameTool,
  "x402-strip-accents": stripAccentsTool,
  "x402-normalize-whitespace": normalizeWhitespaceTool,
  "x402-alphabet-index": alphabetIndexTool,
  "x402-extract-ips": extractIpsTool,
  "x402-country-codes": countryCodesTool,
  "x402-extract-nums": extractNumbersTool,
  "x402-strip-markdown": stripMarkdownTool,
  "x402-url-resolve": urlResolveTool,
  "x402-extract-times": extractTimesTool,
  "x402-extract-money": extractMoneyTool,
  "x402-iso-week": isoWeekTool,
  "x402-extract-macs": extractMacsTool,
  "x402-fiscal-quarter": fiscalQuarterTool,
  "x402-extract-cashtags": extractCashtagsTool,
  "x402-extract-hex-colors": extractHexColorsTool,
  "x402-extract-rgb-colors": extractRgbColorsTool,
  "x402-extract-timezones": extractTimezonesTool,
  "x402-extract-ports": extractPortsTool,
  "x402-extract-measurements": extractMeasurementsTool,
  "x402-extract-md-links": extractMdLinksTool,
  "x402-extract-handles": extractHandlesTool,
  "x402-extract-emojis": extractEmojisTool,
  "x402-extract-code-blocks": extractCodeBlocksTool,
  "x402-extract-uuids": extractUuidsTool,
  "x402-extract-roman-numerals": extractRomanNumeralsTool,
  "x402-number-words": numberWordsTool,
  "x402-extract-quotes": extractQuotesTool,
  "x402-extract-file-paths": extractFilePathsTool,
  "x402-extract-temperatures": extractTemperaturesTool,
  "x402-extract-versions": extractVersionsTool,
  "x402-extract-palindromes": extractPalindromesTool,
  "x402-extract-hashtags": extractHashtagsTool,
  "x402-extract-acronyms": extractAcronymsTool,
  "x402-extract-coordinates": extractCoordinatesTool,
  "x402-extract-distances": extractDistancesTool,
  "x402-extract-volumes": extractVolumesTool,
  "x402-extract-speeds": extractSpeedsTool,
  "x402-extract-fractions": extractFractionsTool,
  "x402-extract-elevations": extractElevationsTool,
  "x402-extract-bearings": extractBearingsTool,
  "x402-extract-dimensions": extractDimensionsTool,
  "x402-extract-ages": extractAgesTool,
  "x402-extract-angles": extractAnglesTool,
  "x402-extract-geohashes": extractGeohashesTool,
  "x402-extract-isbns": extractIsbnsTool,
  "x402-extract-ratios": extractRatiosTool,
  "x402-cron-next-run": cronNextRunTool,
  "x402-url-normalize": urlNormalizeTool,
  "x402-rot-cipher": rotCipherTool,
  "x402-roman-convert": romanConvertTool,
  "x402-extract-dates": extractDatesTool,
  "x402-swift-bic": swiftBicTool,
  "x402-nato-alphabet": natoAlphabetTool,
  "x402-t9": t9Tool,
  "x402-slugify": slugifyTool,
  "x402-regex": regexTool,
  "x402-base64": base64Tool,
  "x402-email-validate": emailValidateTool,
  "x402-srt-shift": srtShiftTool,
  "x402-support-reply": supportReplyTool,
  "x402-phone-validate": phoneValidateTool,
  "x402-lottery": lotteryTool,
  "x402-barcode": barcodeTool,
  "x402-hash": hashTool,
  "x402-uuid-gen": uuidGenTool,
  "x402-webhook-verify": webhookVerifyTool,
  "x402-secret-token": secretTokenTool,
  "list402": list402Tool,
  "x402-dns-lookup": dnsLookupTool,
  "x402-mercator": mercatorTool,
  "x402-check-endpoint": checkEndpointTool,
  "x402-whois": whoisTool,
  "x402-translate": translateTool,
  "x402-ip-geo": ipGeoTool,
  "x402-define": defineTool,
  "x402-geocode": geocodeTool,
  "x402-jokes": jokesTool,
  "x402-quotes": quotesTool,
  "x402-covid-stats": covidStatsTool,
  "x402-fx": fxTool,
  "x402-holidays": holidaysTool,
  "x402-header-check": headerCheckTool,
  "x402-units": unitsTool,
  "x402-og-meta": ogMetaTool,
  "x402-pdf-text": pdfTextTool,
  "x402-language": languageTool,
  "x402-cron": cronTool,
  "x402-ua-parse": uaParseTool,
  "x402-diff": diffTool,
  "x402-json2csv": json2csvTool,
  "x402-readability": readabilityTool,
  "x402-html-text": htmlTextTool,
  "x402-case": caseTool,
  "x402-phone": phoneTool,
  "x402-csv2json": csv2jsonTool,
  "x402-iban": ibanTool,
  "x402-duration": durationConvertTool,
  "x402-loan-payment": loanTool,
  "x402-invoice-check": invoiceCheckTool,
  "x402-receipt-check": receiptCheckTool,
  "x402-tax-rate-check": taxRateCheckTool,
  "x402-prompt-budget": promptBudgetTool,
  "x402-rate-plan": ratePlanTool,
  "x402-circuit-breaker": circuitBreakerTool,
  "x402-queue-depth": queueDepthTool,
  "x402-deadline-check": deadlineCheckTool,
  "x402-batch-planner": batchPlannerTool,
  "x402-cooldown-jitter": cooldownJitterTool,
  "x402-poll-interval": pollIntervalTool,
  "x402-timeout-advisor": timeoutAdvisorTool,
  "x402-retry-budget": retryBudgetTool,
    "x402-idempotency-key": idempotencyKeyTool,
    "x402-token-estimator": tokenEstimatorTool,
    "x402-context-window-check": contextWindowCheckTool,
    "x402-batch-cost-compare": batchCostCompareTool,
    "x402-webhook-health-check": webhookHealthCheckTool,
    "x402-rate-limit-budget": rateLimitBudgetTool,
    "x402-api-latency-credit": apiLatencyCreditTool,
  "x402-human-vs-agent-cost": humanVsAgentCostTool,
  "x402-free-credit-breakeven": freeCreditBreakevenTool,
  "x402-irresistible-offer": irresistibleOfferTool,
  "x402-value-ladder": valueLadderTool,
  "x402-cac-payback": cacPaybackTool,
  "x402-annual-plan-pricer": annualPlanPricerTool,
  "x402-guarantee-economics": guaranteeEconomicsTool,
  "x402-price-anchor": priceAnchorTool,
  "x402-referral-loop": referralLoopTool,
  "x402-trial-conversion": trialConversionTool,
  "x402-ad-breakeven": adBreakevenTool,
  "x402-ltv-cac": ltvCacTool,
  "x402-nrr": nrrTool,
  "x402-exit-valuation": exitValuationTool,
  "x402-runway": runwayTool,
  "x402-break-even-units": breakEvenUnitsTool,
  "x402-burn-multiple": burnMultipleTool,
  "x402-price-elasticity": priceElasticityTool,
  "x402-nps": npsTool,
  "x402-revenue-churn": revenueChurnTool,
  "x402-agent-task-cost": agentTaskCostTool,
  "x402-api-margin": apiMarginTool,
  "x402-fee-erosion": feeErosionTool,
  "x402-model-mix": modelMixTool,
  "x402-prompt-cache-economics": promptCacheTool,
  "x402-tool-response-cost": toolResponseCostTool,
  "x402-tool-registry-audit": registryAuditTool,
  "x402-agent-retry-cost": retryCostTool,
  "x402-fanout-cost": fanoutCostTool,
  "x402-session-growth-cost": sessionGrowthTool,
  "x402-duplicate-work-tax": duplicateWorkTool,
  "x402-plan-churn-cost": planChurnTool,
  "x402-loop-overrun-cost": loopOverrunTool,
  "x402-idle-run-cost": idleRunTool,
  "x402-handoff-cost": handoffTool,
  "x402-crash-redo-cost": crashRedoTool,
  "x402-memory-bloat-cost": memoryBloatTool,
  "x402-tool-schema-cost": toolSchemaTool,
  "x402-eval-suite-cost": evalSuiteTool,
  "x402-verbosity-cost": verbosityTool,
  "x402-agent-overlap-cost": agentOverlapTool,
  "x402-history-reread-cost": historyRereadTool,
  "x402-model-escalation-cost": modelEscalationTool,
  "x402-thinking-token-tax": thinkingTokenTool,
  "x402-secure-random": secureRandomTool,
  "x402-cold-start-cost": coldStartTool,
  "x402-vision-token-cost": visionTokenCostTool,
  "x402-structured-output-tax": structuredOutputTaxTool,
  "x402-audio-token-cost": audioTokenCostTool,
  "eudr-deadline": eudrDeadlineTool,
  "gdpr-dsr-clock": gdprDsrClockTool,
  "x402-rerank-cost": rerankCostTool,
  "x402-video-token-cost": videoTokenCostTool,
  "x402-model-fallback-cost": modelFallbackCostTool,
  "x402-token-latency-budget": tokenLatencyBudgetTool,
  "x402-model-swap-tradeoff": modelSwapTradeoffTool,
  "x402-agent-position-check": agentPositionCheckTool,
  "x402-agent-budget-pacing": agentBudgetPacingTool,
  "x402-agent-fleet-budget": agentFleetBudgetTool,
  "x402-auth-split-fit": authSplitFitTool,
  "x402-payto-stability": paytoStabilityTool,
  "x402-directory-coverage": directoryCoverageTool,
  "x402-delist-risk": delistRiskTool,
  "x402-price-drift": priceDriftTool,
  "x402-seller-safety": sellerSafetyTool,
  "x402-search-rank": searchRankTool,
  "x402-ontario-visibility": ontarioVisibilityTool,
  "x402-ontario-readiness": ontarioReadinessTool,
  "x402-bazaar-metadata": bazaarMetadataTool,
  "x402-price-benchmark": priceBenchmarkTool,
  "x402-payment-policy": paymentPolicyTool,
  "x402-agent-delegation-scope": delegationScopeTool,
  "x402-refund-sla": refundSlaTool,
  "x402-friction-log": frictionLogTool,
  "x402-vendor-allowlist": vendorAllowlistTool,
  "x402-delegation-arc": delegationArcTool,
  "x402-asc-conformance": ascConformanceTool,
  "x402-asc-policy-bundle": ascPolicyBundleTool,
  "x402-ucp-readiness": ucpReadinessTool,
  "x402-cf-gateway-audit": cfGatewayAuditTool,
  "x402-ap2-mandate-audit": ap2MandateAuditTool,
  "x402-acp-checkout-audit": acpCheckoutAuditTool,
  "x402-a2a-agent-card-audit": a2aAgentCardAuditTool,
  "x402-position-sizing": positionSizingTool,
  "x402-invoice-dispute": invoiceDisputeTool,
  "x402-seller-standing": sellerStandingTool,
  "x402-xrpl-address-verify": xrplAddressVerifyTool,
  "x402-xrpl-rail-choice": xrplRailChoiceTool,
  "x402-xrpl-dispute-pack": xrplDisputePackTool,
  "x402-xrpl-micropay-fit": xrplMicropayFitTool,
  "x402-xrpl-trustline-cost": xrplTrustlineCostTool,
  "x402-upto-plan": uptoPlanTool,
  "x402-buyer-concentration": buyerConcentrationTool,
  "x402-category-fit": categoryFitTool,
  "x402-seller-qualification": sellerQualificationTool,
  "x402-volume-hygiene": volumeHygieneTool,
  "x402-support-deflection-roi": supportDeflectionRoiTool,
  "x402-cart-abandonment-recovery": cartRecoveryTool,
  "x402-docs-decay-cost": docsDecayTool,
  "x402-incident-oncall-cost": oncallCostTool,
  "x402-abtest-runtime-cost": abtestCostTool,
  "x402-reconciliation-cost": reconciliationCostTool,
  "x402-contractor-vs-hire": contractorVsHireTool,
  "x402-email-blast-roi": emailBlastRoiTool,
  "x402-spend-guard-roi": spendGuardRoiTool,
  "x402-auth-cost-per-user": authCostTool,
  "x402-payroll-run-cost": payrollRunCostTool,
  "x402-copilot-dev-roi": copilotDevRoiTool,
  "x402-canva-design-cost": canvaDesignCostTool,
  "x402-notify-channel-cost": notifyChannelCostTool,
  "x402-build-minute-cost": buildMinuteCostTool,
  "x402-dunning-recovery-roi": dunningRecoveryRoiTool,
  "x402-referral-program-roi": referralProgramRoiTool,
  "x402-loyalty-points-liability": loyaltyPointsLiabilityTool,
  "x402-shipping-sla-cost": shippingSlaCostTool,
  "x402-webinar-roi": webinarRoiTool,
  "x402-chargeback-fight-roi": chargebackFightRoiTool,
  "x402-dso-reduction-roi": dsoReductionRoiTool,
  "x402-uptime-sla-credit": uptimeSlaCreditTool,
  "x402-reorder-point-cost": reorderPointCostTool,
  "x402-affiliate-payout-audit": affiliatePayoutAuditTool,
  "x402-email-sequence-decay": emailSequenceDecayTool,
  "x402-ad-fatigue-rotate": adFatigueRotateTool,
  "x402-fba-storage-fee": fbaStorageFeeTool,
  "x402-annual-discount-fit": annualDiscountFitTool,
  "x402-freemium-margin": freemiumMarginTool,
  "x402-cold-email-warmup": coldEmailWarmupTool,
  "x402-cancel-flow-save-rate": cancelFlowSaveRateTool,
  "x402-podcast-sponsor-roi": podcastSponsorRoiTool,
  "x402-app-store-tax-fit": appStoreTaxFitTool,
  "x402-influencer-seeding-roi": influencerSeedingRoiTool,
  "x402-sales-call-no-show-cost": salesCallNoShowCostTool,
  "x402-seo-content-decay-cost": seoContentDecayCostTool,
  "x402-subscription-pause-fit": subscriptionPauseFitTool,
  "x402-churn-prediction-payback": churnPredictionPaybackTool,
  "x402-review-response-roi": reviewResponseRoiTool,
  "x402-email-deliverability-cost": emailDeliverabilityCostTool,
  "x402-channel-payback-fit": channelPaybackFitTool,
  "x402-price-increase-fit": priceIncreaseFitTool,
  "x402-trial-length-fit": trialLengthFitTool,
  "x402-onboarding-ttv-cost": onboardingTtvCostTool,
  "x402-landing-page-abandonment-cost": landingPageAbandonmentCostTool,
  "x402-review-incentive-fit": reviewIncentiveFitTool,
  "x402-pricing-page-teardown-cost": pricingPageTeardownCostTool,
  "x402-support-sla-fit": supportSlaFitTool,
  "x402-community-mrr-cost": communityMrrCostTool,
  "x402-lead-response-time-cost": leadResponseTimeCostTool,
  "x402-usage-based-pricing-fit": usageBasedPricingFitTool,
  "x402-invoice-late-fee-fit": invoiceLateFeeFitTool,
  "x402-csat-roi-fit": csatRoiFitTool,
  "x402-exit-intent-popup-fit": exitIntentPopupFitTool,
  "x402-email-segment-roi-fit": emailSegmentRoiFitTool,
  "x402-referral-program-fit": referralProgramFitTool,
  "x402-affiliate-commission-fit": affiliateCommissionFitTool,
  "x402-loyalty-points-fit": loyaltyPointsFitTool,
  "x402-free-shipping-threshold-fit": freeShippingThresholdFitTool,
  "x402-meeting-cost": meetingCostTool,
  "x402-notification-priority": notificationPriorityTool,
  "x402-workflow-pricing": workflowPricingTool,
  "x402-signature-sla": signatureSlaTool,
  "x402-task-queue-cost": taskQueueCostTool,
  "x402-crm-followup-roi": crmFollowupRoiTool,
  "x402-subscription-health": subscriptionHealthTool,
  "x402-agent-unit-economics": agentUnitEconomicsTool,
  "x402-delegation-cap": delegationCapTool,
  "x402-action-log-chain": actionLogChainTool,
  "x402-keyless-roi": keylessRoiTool,
  "x402-earn-readiness": earnReadinessTool,
  "x402-tool-reputation": toolReputationTool,
  "x402-marginal-value": marginalValueTool,
  "x402-vendor-compare": vendorCompareTool,
  "x402-payment-methods-manifest": paymentMethodsManifestTool,
  "x402-metered-session": meteredSessionTool,
  "x402-liability-terms": liabilityTermsTool,
  "x402-dispute-log-spec": disputeLogSpecTool,
  "x402-chargeback-risk": chargebackRiskTool,
  "x402-seller-payer-stats": sellerPayerStatsTool,
  "x402-jurisdiction-check": jurisdictionCheckTool,
  "x402-insurance-fit": insuranceFitTool,
  "x402-audit-log-spec": auditLogSpecTool,
  "x402-review-feed": reviewFeedTool,
  "x402-first-tx-flag": firstTxFlagTool,
  "x402-payment-hold": paymentHoldTool,
  "x402-conditional-settlement": conditionalSettlementTool,
  "x402-seller-identity": sellerIdentityTool,
  "x402-payer-attestation": payerAttestationTool,
  "x402-proof-of-agency": proofOfAgencyTool,
  "x402-protocol-coverage": protocolCoverageTool,
  "x402-can-i-pay": canIPayTool,
  "x402-agent-trust-ladder": agentTrustLadderTool,
  "x402-agent-market-share": agentMarketShareTool,
  "x402-agent-accountant-loop": accountantLoopTool,
  "x402-agent-age-check": agentAgeCheckTool,
  "x402-registry-noise-index": registryNoiseIndexTool,
  "x402-payee-binding-check": payeeBindingCheckTool,
  "x402-lifecycle-audit": lifecycleAuditTool,
  "x402-lnbtc-readiness": lnbtcReadinessTool,
  "x402-splits-validator": splitsValidatorTool,
  "x402-chain-price-fit": chainPriceFitTool,
  "x402-pii-redact": piiRedactTool,
  "x402-agent-readiness": agentReadinessTool,
  "x402-payer-quality-audit": payerQualityAuditTool,
  "x402-foundation-readiness": foundationReadinessTool,
  "x402-monetization-gateway-readiness": mgReadinessTool,
  "x402-mcp-listing-check": mcpListingCheckTool,
  "x402-price-intel": priceIntelTool,
  "x402-sla-check": slaCheckTool,
  "x402-test-buy-readiness": testBuyReadinessTool,
  "x402-quote-stability-check": quoteStabilityCheckTool,
  "x402-overcharge-guard": overchargeGuardTool,
  "x402-buyer-conformance-suite": buyerConformanceSuiteTool,
  "x402-organic-bar-check": organicBarCheckTool,
  "x402-organic-progress-tracker": organicProgressTrackerTool,
  "x402-promoted-placement-fit": promotedPlacementFitTool,
  "x402-retention-bar-check": retentionBarCheckTool,
  "x402-agent-credential-exposure": agentCredentialExposureTool,
  "x402-delivery-proof": deliveryProofTool,
  "x402-dispute-pack": disputePackTool,
  "x402-split-net": splitNetTool,
  "x402-discovery-files": discoveryFilesTool,
  "catalog": catalogGatewayTool,
  "x402-wait-strategy-cost": waitStrategyTool,
  "x402-quote-timeout-check": quoteTimeoutTool,
  "x402-price-band-fit": priceBandFitTool,
  "x402-description-quality": descriptionQualityTool,
  "x402-rail-fit": railFitTool,
  "x402-upto-fit": uptoFitTool,
  "x402-clearing-fit": clearingFitTool,
  "x402-batch-settle-fit": batchSettleFitTool,
  "x402-escrow-session-fit": escrowSessionFitTool,
  "x402-settle-schedule-fit": settleScheduleFitTool,
  "x402-refund-buffer-fit": refundBufferFitTool,
  "x402-mpp-fit": mppFitTool,
    "x402-uptime-sla-calculator": uptimeSlaCalculatorTool,
  "x402-md-links": mdLinksTool,
  "x402-embed-bill": embedBillTool,
  "x402-observability-cost": observabilityCostTool,
  "x402-error-budget-cost": errorBudgetCostTool,
  "x402-agent-compliance-cost": agentComplianceCostTool,
  "x402-agent-email-campaign-cost": emailCampaignCostTool,
  "x402-warehouse-scan-cost": warehouseScanCostTool,
  "x402-agent-localization-cost": localizationCostTool,
  "x402-feature-flag-cost": featureFlagCostTool,
  "x402-vector-search-cost": vectorSearchCostTool,
  "x402-agent-contract-cost": agentContractCostTool,
  "x402-agent-call-minutes-cost": callMinutesCostTool,
  "x402-agent-data-labeling-cost": dataLabelingCostTool,
  "x402-agent-ci-minutes-cost": ciMinutesCostTool,
  "x402-agent-scheduling-cost": schedulingCostTool,
  "x402-agent-copyqa-cost": copyQaCostTool,
  "x402-agent-egress-cost": egressCostTool,
  "x402-agent-secrets-cost": secretsCostTool,
  "x402-agent-form-builder-cost": formBuilderCostTool,
  "x402-agent-kb-cost": knowledgeBaseCostTool,
  "x402-agent-helpdesk-cost": helpdeskCostTool,
  "x402-agent-backup-cost": backupCostTool,
  "x402-agent-status-page-cost": statusPageCostTool,
  "x402-agent-sms-cost": smsCostTool,
  "x402-agent-transcription-cost": transcriptionCostTool,
  "x402-agent-maps-cost": mapsCostTool,
  "x402-agent-scraper-cost": scraperCostTool,
  "x402-agent-accounting-cost": accountingCostTool,
  "x402-agent-adspend-cost": adspendCostTool,
  "x402-agent-crm-cost": crmCostTool,
  "x402-agent-support-resolution-cost": supportResolutionCostTool,
  "x402-agent-time-tracking-cost": timeTrackingCostTool,
  "x402-agent-seo-tools-cost": seoToolsCostTool,
  "x402-agent-olap-cost": olapCostTool,
  "x402-agent-storage-cost": storageCostTool,
  "x402-agent-survey-cost": surveyCostTool,
  "x402-agent-webinar-cost": webinarCostTool,
  "x402-agent-recruiting-cost": recruitingCostTool,
  "x402-agent-workspace-cost": workspaceCostTool,
  "x402-agent-translation-cost": translationCostTool,
  "x402-agent-standup-cost": standupCostTool,
  "x402-agent-kyc-cost": kycCostTool,
  "x402-agent-background-check-cost": backgroundCheckCostTool,
  "x402-agent-stock-photos-cost": stockPhotosCostTool,
  "x402-agent-render-cost": renderCostTool,
  "x402-agent-proxy-cost": proxyCostTool,
  "x402-agent-captcha-cost": captchaCostTool,
  "x402-agent-voip-cost": voipCostTool,
  "x402-agent-bug-bounty-cost": bugBountyCostTool,
  "x402-agent-job-board-cost": jobBoardCostTool,
  "x402-agent-conference-cost": conferenceCostTool,
  "x402-agent-ecommerce-cost": ecommerceCostTool,
  "x402-agent-legal-cost": legalCostTool,
  "x402-agent-lms-cost": lmsCostTool,
  "x402-agent-plagiarism-cost": plagiarismCostTool,
  "x402-agent-whiteboard-cost": whiteboardCostTool,
  "x402-agent-password-manager-cost": passwordManagerCostTool,
  "x402-agent-webhosting-cost": webhostingCostTool,
  "x402-agent-slack-cost": slackCostTool,
  "x402-agent-stripe-cost": stripeCostTool,
  "x402-agent-cloudflare-cost": cloudflareCostTool,
  "x402-agent-api-gateway-cost": apiGatewayCostTool,
  "x402-agent-lambda-cost": lambdaCostTool,
  "x402-agent-booking-noshow-cost": bookingNoShowTool,
  "x402-agent-retool-cost": retoolCostTool,
  "x402-agent-session-replay-cost": agentSessionReplayCostTool,
  "x402-agent-pm-seat-cost": pmSeatCostTool,
  "x402-agent-airtable-cost": airtableCostTool,
  "x402-agent-notion-cost": notionCostTool,
  "x402-agent-analytics-cost": analyticsCostTool,
  "x402-agent-newsletter-cost": newsletterCostTool,
  "x402-agent-database-cost": databaseCostTool,
  "x402-agent-llm-spend-cost": llmSpendCostTool,
  "x402-agent-mpp-channel-cost": mppChannelCostTool,
  "x402-micropayments-price-floor": priceFloorTool,
  "x402-chain-coverage-cost": chainCoverageTool,
  "x402-agent-approval-lag-cost": approvalLagTool,
  "x402-payer-risk-cost": payerRiskTool,
  "x402-agent-web-bot-auth-cost": webBotAuthTool,
  "x402-figma-seat-cost": figmaSeatCostTool,
  "x402-search-api-cost": searchApiCostTool,
  "x402-image-cdn-cost": imageCdnCostTool,
  "x402-realtime-connections-cost": realtimeConnectionsCostTool,
  "x402-headless-cms-cost": headlessCmsCostTool,
  "x402-cdp-event-cost": cdpEventCostTool,
  "x402-session-replay-cost": sessionReplayCostTool,
  "x402-async-video-cost": asyncVideoCostTool,
  "x402-rank-tracking-cost": rankTrackingCostTool,
  "x402-sandbox-fit": sandboxFitTool,
  "x402-image-gen-cost": imageGenCostTool,
  "x402-tts-cost": ttsCostTool,
  "x402-video-gen-cost": videoGenCostTool,
  "x402-lifetime-deal-fit": lifetimeDealFitTool,
  "x402-bank-link-cost": bankLinkCostTool,
  "x402-browser-agent-cost": browserAgentCostTool,
  "x402-ocr-cost": ocrCostTool,
  "x402-ssl-cert-cost": sslCertCostTool,
  "x402-cohort-mrr-forecast": cohortMrrForecastTool,
  "x402-machine-paywall-fit": machinePaywallFitTool,
  "x402-agent-autonomy-fit": agentAutonomyFitTool,
  "x402-agent-permission-fit": agentPermissionFitTool,
  "x402-agent-orchestration-cost": agentOrchestrationCostTool,
  "x402-agent-spend-cap-fit": agentSpendCapFitTool,
  "x402-agent-token-vault-fit": agentTokenVaultFitTool,
  "x402-instant-settlement-value": instantSettlementValueTool,
  "x402-agent-audit-trail-fit": agentAuditTrailFitTool,
  "x402-browser-fleet-hosting-fit": browserFleetHostingFitTool,
  "x402-tool-paywall-fit": toolPaywallFitTool,
  "x402-agent-model-router-fit": agentModelRouterFitTool,
  "x402-data-licensing-fit": dataLicensingFitTool,
  "x402-agent-liability-fit": agentLiabilityFitTool,
  "x402-agent-marketplace-fit": agentMarketplaceFitTool,
  "x402-net-terms-vs-instant-fit": netTermsVsInstantFitTool,
  "x402-guided-onboarding-fit": guidedOnboardingFitTool,
  "x402-clearing-readiness": clearingReadinessTool,
  "x402-kya-tier-fit": kyaTierFitTool,
  "x402-regional-rail-fit": regionalRailFitTool,
  "x402-chain-fit": x402ChainFitTool,
  "x402-funnel-gap": x402FunnelGapTool,
  "x402-workspace-mcp-quota-fit": x402WorkspaceMcpQuotaFitTool,
  "x402-price-cap-fit": x402PriceCapFitTool,
  "x402-settlement-survival": x402SettlementSurvivalTool,
  "x402-shibarium-rail-fit": x402ShibariumRailFitTool,
  "x402-payer-quality-classifier": x402PayerQualityClassifierTool,
  "x402-xdc-rail-fit": x402XdcRailFitTool,
  "x402-sui-rail-fit": x402SuiRailFitTool,
  "x402-agentic-checkout-fit": x402AgenticCheckoutFitTool,
  "x402-price-anchor-fit": x402PriceAnchorFitTool,
  "x402-price-test-fit": x402PriceTestFitTool,
  "x402-directory-listing-roi": x402DirectoryListingRoiTool,
  "x402-agent-budget-planner": x402AgentBudgetPlannerTool,
  "x402-personal-agent-opt": x402PersonalAgentOptTool,
  "x402-tron-usdt-fit": x402TronUsdtFitTool,
  "x402-real-volume-audit": x402RealVolumeAuditTool,
  "x402-shopping-agent-pricing": x402ShoppingAgentPricingTool,
  "x402-skill-supply-chain-audit": x402SkillSupplyChainAuditTool,
  "x402-3d-commerce-fit": x402ThreeDCommerceFitTool,
  "x402-free-competitor-fit": x402FreeCompetitorFitTool,
  "x402-promo-agent-exposure": x402PromoAgentExposureTool,
  "x402-offer-surface-fit": x402OfferSurfaceFitTool,
  "x402-chat-commerce-fit": x402ChatCommerceFitTool,
  "x402-billing-semantics-fit": x402BillingSemanticsFitTool,
  "x402-undercut-response-fit": x402UndercutResponseFitTool,
  "x402-storefront-vs-domain-fit": x402StorefrontVsDomainFitTool,
  "x402-storefront-buyable-audit": x402StorefrontBuyableAuditTool,
  "x402-staq-wallet-fit": x402StaqWalletFitTool,
  "x402-sui-vault-fit": x402SuiVaultFitTool,
  "x402-agent-checkout-survival": x402CheckoutSurvivalTool,
  "x402-catalog-shortlist": x402CatalogShortlistTool,
  "x402-card-vs-protocol-fit": cardVsProtocolFitTool,
  "x402-payout-threshold-timing": payoutThresholdTimingTool,
  "x402-wallet-fund-fit": walletFundFitTool,
  "x402-ai-act-disclosure-fit": aiActDisclosureFitTool,
  "x402-seller-protection-fit": sellerProtectionFitTool,
  "x402-agent-partner-conversion-fit": agentPartnerConversionFitTool,
  "x402-split-payout-fit": splitPayoutFitTool,
  "x402-seller-traction-benchmark": sellerTractionBenchmarkTool,
  "wcag-page-audit": wcagPageAuditTool,
  "cookie-consent-audit": cookieConsentAuditTool,
  "store-social-proof-audit": storeSocialProofAuditTool,
  "checkout-trust-audit": checkoutTrustAuditTool,
  "form-friction-audit": formFrictionAuditTool,
  "pricing-trust-audit": pricingTrustAuditTool,
  "invoice-pay-guard": invoicePayGuardTool,
  "affiliate-program-audit": affiliateProgramAuditTool,
  "subscription-recovery-readiness": subscriptionRecoveryReadinessTool,
  "review-schema-mismatch": reviewSchemaMismatchTool,
  "email-capture-audit": emailCaptureAuditTool,
  "woo-ucp-readiness": wooUcpReadinessTool,
  "returns-shipping-clarity": returnsShippingClarityTool,
  "seller-proof-claim-audit": sellerProofClaimAuditTool,
  "gift-card-buy-guard": giftCardBuyGuardTool,
  "digital-product-detail-guard": digitalProductDetailGuardTool,
  "invoice-create-guard": invoiceCreateGuardTool,
  "checkout-total-guard": checkoutTotalGuardTool,
  "topup-buy-guard": topupBuyGuardTool,
  "esim-buy-guard": esimBuyGuardTool,
  "invoice-status-guard": invoiceStatusGuardTool,
  "lookalike-domain-scan": lookalikeDomainScanTool,
  "eori-check": eoriCheckTool,
  "npm-license-audit": npmLicenseAuditTool,
  "security-txt-audit": securityTxtAuditTool,
  "privacy-policy-gdpr-gap": privacyPolicyGdprGapTool,
  "saas-pricing-page-extract": saasPricingPageExtractTool,
  "pypi-license-audit": pypiLicenseAuditTool,
  "openapi-agent-readiness-audit": openapiAgentReadinessAuditTool,
  "adstxt-audit": adstxtAuditTool,
  "fatca-giin-check": fatcaGiinCheckTool,
  "mic-lookup": micLookupTool,
  "nonprofit-eligibility-check": nonprofitEligibilityCheckTool,
  "bundle-payee-clearance": bundlePayeeClearanceTool,
  "agent-payee-checks": agentPayeeChecksTool,
  "bundle-vendor-onboarding": bundleVendorOnboardingTool,
  "bundle-x402-seller-audit": bundleX402SellerAuditTool,
  "counterparty-dossier": counterpartyDossierTool,
  "venue-status": venueStatusTool,
  "store-buy-check": storeBuyCheckTool,
  "pay-guard": payGuardTool,
  "seller-launch-check": sellerLaunchCheckTool,
  "x402-extract-bloodtypes": extractBloodtypesTool,
  "x402-extract-imeis": extractImeisTool,
  "x402-extract-pluscodes": extractPluscodesTool,
  "x402-extract-shoesizes": extractShoesizesTool,
  "x402-extract-vins": extractVinsTool,
  "x402-morse-code": morseCodeTool,
  ...SAAS1000_TOOLS,
  ...PROFITABLE_ANALOG_TOOLS,
};

async function handler(req, res, deps = {}) {
  const slug = String((req.query && req.query.tool) || "").toLowerCase();
  // mydata-precheck only: the fixed disclaimer goes on this tool's shared-rate-limit 429 and on its
  // 402 JSON body as a top-level field (QA P2, 16 Dec 2026). Other tools are untouched.
  if (slug === "mydata-precheck" || slug === "mydata-precheck-preview") {
    // track the status set via res.status(): plain adapters (local harness) do not expose res.statusCode
    let code = res.statusCode;
    if (typeof res.status === "function") {
      const status = res.status.bind(res);
      res.status = (c) => { code = c; return status(c); };
    }
    const withDisclaimer = (body) => (body && typeof body === "object" && !Array.isArray(body) && body.disclaimer === undefined ? { ...body, disclaimer: MYDATA_DISCLAIMER } : body);
    // keep the PAYMENT-REQUIRED header and the x402 WWW-Authenticate "Payment <b64>" blob equal to the 402 body
    const addToB64Json = (v) => {
      try {
        const o = JSON.parse(Buffer.from(String(v), "base64").toString("utf8"));
        if (!o || typeof o !== "object" || Array.isArray(o) || o.disclaimer !== undefined) return v;
        const next = Buffer.from(JSON.stringify(withDisclaimer(o))).toString("base64");
        // B1: keep PAYMENT-REQUIRED under 1.8KB even after the mydata disclaimer is added.
        return next.length < 1800 ? next : v;
      } catch { return v; }
    };
    if (typeof res.setHeader === "function") {
      const setHeader = res.setHeader.bind(res);
      res.setHeader = (k, v) => {
        const name = String(k).toLowerCase();
        if (name === "payment-required") v = addToB64Json(v);
        else if (name === "www-authenticate") {
          const fix = (x) => (typeof x === "string" && x.startsWith("Payment ") && !x.includes("=") ? "Payment " + addToB64Json(x.slice(8)) : x);
          v = Array.isArray(v) ? v.map(fix) : fix(v);
        }
        return setHeader(k, v);
      };
    }
    const json = res.json.bind(res);
    res.json = (body) => {
      if (code === undefined) code = res.statusCode;
      if (code === 402 || code === 429) body = withDisclaimer(body);
      return json(body);
    };
  }
  if (slug === "_health") return handleHealth(req, res, deps);
  if (slug === "_stats") return handleStats(req, res, deps);
  if (slug.endsWith("-preview") && !previewRateLimit(req, res)) return;
  // venue-status gets a DEDICATED preview: the generic preview caches responses
  // for 10 minutes, which is too long for a live status decision. This branch
  // stays under the shared *-preview rate limit, sets no-store, uses no pcache.
  if (slug === "venue-status-preview") return serveVenueStatusPreview(req, res, deps);
  if (slug === "store-buy-check-preview") return serveStoreBuyCheckPreview(req, res, deps);
  if (slug === "pay-guard-preview") return servePayGuardPreview(req, res, deps);
  if (slug === "seller-launch-check-preview") return serveSellerLaunchCheckPreview(req, res, deps);
  if (slug === "agent-pay-guard-preview") {
    const { agentPayGuardDailyLimit } = await import("../_lib/agent-pay-guard-limit.mjs");
    if (!(await agentPayGuardDailyLimit(req, res))) return;
  }
  if (slug === "source-search-preview") return sourceSearchPreview(req, res, deps);
  if (slug === "csv-preflight-preview") return csvPreflightPreview(req, res, deps);
  if (slug === "mydata-precheck-preview") return mydataPrecheckPreview(req, res);
  if (slug === "vendor-legal-audit-preview") return serveVendorLegalPreview(req, res, deps);
  if (slug === "subject-line-length-free-preview" && TOOLS["subject-line-length-preview"]) return serveGenericPreview(TOOLS["subject-line-length-preview"], req, res, deps);
  if (slug.endsWith("-preview")) {
    const base = slug.slice(0, -"-preview".length);
    const baseTool = TOOLS[base];
    // Audit fix (22 Dec): POST previews must use the caller's body, not fall
    // back to the canned example. Vercel Node functions do not parse bodies
    // into req.query, so a POST to a -preview route previously returned the
    // example verdict while the buyer thought it graded their own input.
    if (String(req.method || "GET").toUpperCase() === "POST" && !req.query) {
      req.query = {};
    }
    if (String(req.method || "GET").toUpperCase() === "POST") {
      res.setHeader("Cache-Control", "no-store, max-age=0");
      res.setHeader("CDN-Cache-Control", "no-store");
      res.setHeader("Vercel-CDN-Cache-Control", "no-store");
      const parsedBody = await parseJsonObjectBody(req, { allowEmpty: true });
      if (!parsedBody.ok) return sendJsonError(res, parsedBody);
      if (!parsedBody.empty) req.query = { ...(req.query || {}), ...parsedBody.value };
    }
    if (baseTool && baseTool.slug !== "source-search") return serveGenericPreview(baseTool, req, res, deps);
  }
  const tool = TOOLS[slug];
  if (!tool) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    return res.status(404).json({
      ok: false,
      error: "unknown_tool",
      charged: false,
      tool: slug,
      count: Object.keys(TOOLS).length + 1, // plus /api/x402-store-check
      discovery: "https://sipiteno.com/.well-known/x402",
      openapi: "https://sipiteno.com/openapi.json",
      hint: "Use a paid route path from discovery or OpenAPI. Free preview is <slug>-preview.",
    });
  }
  const want = String(tool.method || "GET").toUpperCase();
  const got = String(req.method || "GET").toUpperCase();
  if (got === "OPTIONS") return servePaid(tool, req, res, deps);
  // HEAD probes get the same 402 challenge as GET (servePaid already allows HEAD);
  // a bare 405 fails directory verification (2 Jan 2027 API quality sweep).
  if (got !== want && got !== "HEAD" && !(want === "POST" && got === "GET")) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Allow", want);
    return res.status(405).json({
      ok: false,
      error: "method_not_allowed",
      charged: false,
      tool: slug,
      allowed: want,
      got,
      hint: `Retry with ${want}. Unpaid ${want} returns the 402 challenge; preview is /api/x402/${slug === "subject-line-length-preview" ? "subject-line-length-free-preview" : slug + "-preview"}.`
    });
  }
  if (slug === "agent-payee-checks" && got === "POST") {
    const parsedBody = await parseJsonObjectBody(req, { allowEmpty: true });
    if (!parsedBody.ok) return sendJsonError(res, parsedBody);
    if (!parsedBody.empty) req.body = parsedBody.value;
    const payees = parsedBody.value && Array.isArray(parsedBody.value.payees) ? parsedBody.value.payees : null;
    const count = payees ? Math.min(Math.max(payees.length, 1), 10) : 1;
    const scaled = { ...tool, priceAtomic: 20000 * count, priceLabel: (0.02 * count).toFixed(2) };
    return servePaid(scaled, req, res, deps);
  }
  return servePaid(tool, req, res, deps);
}


export default withX402RequestLog(handler);
