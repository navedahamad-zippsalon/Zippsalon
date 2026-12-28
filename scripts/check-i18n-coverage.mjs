import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(projectRoot, 'src');
const localeRoot = path.join(sourceRoot, 'locales');
const languages = ['en', 'hi', 'hi-Latn'];
const localeDirectory = (language) => language === 'hi-Latn' ? 'hi-en' : language;
const visibleTextAttributes = new Set(['alt', 'aria-label', 'description', 'label', 'placeholder', 'title', 'tooltip']);
const listHardcoded = process.argv.includes('--list-hardcoded');
const requiredMenuTranslationKeys = [
  'navigation.main_navigation', 'navigation.dashboard', 'navigation.feed', 'navigation.feed_posts', 'navigation.feed_stories',
  'navigation.salons', 'navigation.whatsapp', 'navigation.whatsapp_dashboard', 'navigation.whatsapp_connections',
  'navigation.whatsapp_campaigns', 'navigation.whatsapp_templates', 'navigation.whatsapp_contacts', 'navigation.whatsapp_messages',
  'navigation.whatsapp_automation', 'navigation.whatsapp_usage', 'navigation.whatsapp_settings', 'navigation.branches',
  'navigation.staff', 'navigation.inventory', 'navigation.inventory_products_menu', 'navigation.inventory_categories',
  'navigation.inventory_stock', 'navigation.inventory_reports', 'navigation.inventory_low_stock', 'navigation.inventory_out_of_stock',
  'navigation.inventory_stock_movement', 'navigation.inventory_inventory_consumption', 'navigation.attendance', 'navigation.services',
  'navigation.services_categories', 'navigation.customers', 'navigation.bookings', 'navigation.billing', 'navigation.access_control',
  'navigation.reports_analytics', 'navigation.reports_dashboard', 'navigation.reports_staff_performance', 'navigation.reports_low_stock',
  'navigation.reports_out_of_stock', 'navigation.reports_stock_movement', 'navigation.reports_inventory_consumption',
  'navigation.reports_customer_summary', 'navigation.reports_customer_retention', 'navigation.reports_revenue', 'navigation.reports_gst',
  'navigation.reports_product_sales', 'navigation.reports_branch_performance', 'navigation.reports_coupons_discounts',
  'navigation.reports_subscriptions', 'navigation.reports_advertisements', 'navigation.expenses', 'navigation.expenses_expense_list',
  'navigation.expenses_add_expense', 'navigation.expenses_expense_categories', 'navigation.expenses_expense_reports',
  'navigation.payment_wallet', 'navigation.payments_payment_overview', 'navigation.payments_payment_transactions',
  'navigation.payments_payment_gateway', 'navigation.payments_refunds', 'navigation.payments_customer_wallet',
  'navigation.payments_wallet_overview', 'navigation.payments_wallet_transactions', 'navigation.payments_booking_commission',
  'navigation.payments_commission_transactions', 'navigation.payments_pending_settlements', 'navigation.payments_settlement_history',
  'navigation.payments_settlement_settings', 'navigation.payments_financial_reports', 'navigation.payments_commission_settings',
  'navigation.wallet_customer_wallet', 'navigation.wallet_wallet_overview', 'navigation.wallet_wallet_transactions',
  'navigation.referral_management', 'navigation.referrals_referral_management', 'navigation.referrals_referral_dashboard',
  'navigation.referrals_referral_campaigns', 'navigation.referrals_all_referrals', 'navigation.referrals_wallet_rewards',
  'navigation.referrals_referral_settings', 'navigation.referrals_customers_referral_codes', 'navigation.referrals_wallet_redemptions',
  'navigation.referrals_referral_reports', 'navigation.referrals_coupons', 'navigation.referrals_subscription_plans',
  'navigation.coupons', 'navigation.subscriptions', 'navigation.subscriptions_subscription_plans', 'navigation.tracking',
  'navigation.tracking_tracking_overview', 'navigation.tracking_user_activity', 'navigation.tracking_login_sessions',
  'navigation.tracking_menu_usage', 'navigation.tracking_customer_app_usage', 'navigation.tracking_vendor_tracking',
  'navigation.tracking_staff_tracking', 'navigation.tracking_customer_tracking', 'navigation.tracking_location_device',
  'navigation.tracking_tracking_analytics', 'navigation.billing_gst', 'navigation.access_control_rbac',
];

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const fullPath = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(fullPath) : [fullPath];
  }));
  return nested.flat();
}

function flatten(value, prefix = '') {
  return Object.entries(value).flatMap(([key, nestedValue]) => {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    return typeof nestedValue === 'string'
      ? [fullKey]
      : nestedValue && typeof nestedValue === 'object'
        ? flatten(nestedValue, fullKey)
        : [];
  });
}

function getValue(dictionary, key) {
  return key.split('.').reduce((value, segment) => (
    value && typeof value === 'object' ? value[segment] : undefined
  ), dictionary);
}

const localeDictionaries = new Map();
for (const language of languages) {
  const files = (await listFiles(path.join(localeRoot, localeDirectory(language))))
    .filter((file) => file.endsWith('.json'));
  const dictionary = new Map();
  for (const file of files) {
    dictionary.set(path.basename(file, '.json'), JSON.parse(await readFile(file, 'utf8')));
  }
  localeDictionaries.set(language, dictionary);
}

const english = localeDictionaries.get('en');
const englishKeys = [...english.entries()].flatMap(([namespace, dictionary]) => (
  flatten(dictionary).map((key) => `${namespace}.${key}`)
));
const sourceFiles = (await listFiles(sourceRoot))
  .filter((file) => /\.(ts|tsx)$/.test(file));
const translationCalls = new Set();
const hardcodedCandidates = [];
for (const file of sourceFiles) {
  const content = await readFile(file, 'utf8');
  for (const match of content.matchAll(/\bt\(\s*['"]([^'"]+)['"]/g)) {
    translationCalls.add(match[1]);
  }
  if (!file.endsWith('.tsx')) continue;
  const source = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const addCandidate = (node, text) => {
    const normalized = text.replace(/\s+/g, ' ').trim();
    if (!/[A-Za-z\u00c0-\u024f\u0900-\u097f]{2,}/.test(normalized)) return;
    const position = source.getLineAndCharacterOfPosition(node.getStart(source));
    hardcodedCandidates.push({
      file: path.relative(sourceRoot, file),
      line: position.line + 1,
      text: normalized,
    });
  };
  const visit = (node) => {
    if (ts.isJsxText(node)) addCandidate(node, node.text);
    if (ts.isJsxAttribute(node) && visibleTextAttributes.has(node.name.getText(source)) && node.initializer) {
      if (ts.isStringLiteral(node.initializer) || ts.isNoSubstitutionTemplateLiteral(node.initializer)) {
        addCandidate(node, node.initializer.text);
      }
      if (ts.isJsxExpression(node.initializer) && node.initializer.expression && ts.isStringLiteral(node.initializer.expression)) {
        addCandidate(node, node.initializer.expression.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}
requiredMenuTranslationKeys.forEach((key) => translationCalls.add(key));

console.log('Checking locale catalog parity and statically referenced t() keys.');
let failed = false;
for (const language of languages) {
  const dictionaries = localeDictionaries.get(language);
  const missing = new Set();
  for (const key of englishKeys) {
    const [namespace, ...segments] = key.split('.');
    const dictionary = dictionaries.get(namespace);
    if (!dictionary || typeof getValue(dictionary, segments.join('.')) !== 'string') {
      missing.add(key);
    }
  }
  for (const key of translationCalls) {
    const [namespace, ...segments] = key.split('.');
    const dictionary = dictionaries.get(namespace);
    if (!dictionary || typeof getValue(dictionary, segments.join('.')) !== 'string') {
      missing.add(key);
    }
  }

  const total = new Set([...englishKeys, ...translationCalls]).size;
  const translated = total - missing.size;
  const percentage = total === 0 ? 100 : Math.round((translated / total) * 100);
  console.log(`${language}: ${percentage}% (${translated}/${total} keys)`);
  if (missing.size > 0) {
    failed = true;
    for (const key of [...missing].sort()) {
      console.error(language === 'hi-Latn'
        ? `  MISSING_HINGLISH_TRANSLATION: ${key}`
        : `  Missing ${language}: ${key}`);
    }
  }
}

if (hardcodedCandidates.length > 0) {
  console.warn(`Found ${hardcodedCandidates.length} hardcoded JSX text/label candidates; these require review and are not included in dictionary coverage.`);
  for (const candidate of hardcodedCandidates.slice(0, listHardcoded ? hardcodedCandidates.length : 20)) {
    console.warn(`  ${candidate.file}:${candidate.line}: ${candidate.text}`);
  }
  if (!listHardcoded && hardcodedCandidates.length > 20) {
    console.warn('  Run with --list-hardcoded to print all candidates.');
  }
}

if (failed) process.exitCode = 1;
