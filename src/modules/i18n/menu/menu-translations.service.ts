import { SupportedLanguage } from "../i18n.translations";
import { MENU_TRANSLATION_KEYS, MenuTranslationKey, resolveMenuTranslationKey } from "./menu-translation.keys";

type MenuLabels = Record<SupportedLanguage, string>;

const menuTranslations: Record<MenuTranslationKey, MenuLabels> = {
    dashboard: { en: "Dashboard", hi: "डैशबोर्ड", "hi-Latn": "Dashboard" },
    feed: { en: "Feed", hi: "फ़ीड", "hi-Latn": "Feed" },
    "feed.posts": { en: "Posts", hi: "पोस्ट", "hi-Latn": "Posts" },
    "feed.stories": { en: "Stories", hi: "स्टोरीज़", "hi-Latn": "Stories" },
    salons: { en: "Salons", hi: "सैलून", "hi-Latn": "Salons" },
    whatsapp: { en: "WhatsApp", hi: "व्हाट्सऐप", "hi-Latn": "WhatsApp" },
    "whatsapp.dashboard": { en: "WhatsApp Dashboard", hi: "व्हाट्सऐप डैशबोर्ड", "hi-Latn": "WhatsApp Dashboard" },
    "whatsapp.connections": { en: "Connections", hi: "कनेक्शन", "hi-Latn": "Connections" },
    "whatsapp.campaigns": { en: "Campaigns", hi: "अभियान", "hi-Latn": "Campaigns" },
    "whatsapp.templates": { en: "Templates", hi: "टेम्पलेट", "hi-Latn": "Templates" },
    "whatsapp.contacts": { en: "Contacts", hi: "संपर्क", "hi-Latn": "Contacts" },
    "whatsapp.messages": { en: "Messages", hi: "संदेश", "hi-Latn": "Messages" },
    "whatsapp.automation": { en: "Automation", hi: "स्वचालन", "hi-Latn": "Automation" },
    "whatsapp.usage": { en: "Usage", hi: "उपयोग", "hi-Latn": "Usage" },
    "whatsapp.settings": { en: "Settings", hi: "सेटिंग्स", "hi-Latn": "Settings" },
    branches: { en: "Branches", hi: "शाखाएँ", "hi-Latn": "Branches" },
    staff: { en: "Staff", hi: "कर्मचारी", "hi-Latn": "Staff" },
    inventory: { en: "Inventory", hi: "इन्वेंटरी", "hi-Latn": "Inventory" },
    "inventory.products": { en: "Products", hi: "उत्पाद", "hi-Latn": "Products" },
    "inventory.categories": { en: "Categories", hi: "श्रेणियाँ", "hi-Latn": "Categories" },
    "inventory.stock": { en: "Stock", hi: "स्टॉक", "hi-Latn": "Stock" },
    "inventory.reports": { en: "Reports", hi: "रिपोर्ट", "hi-Latn": "Reports" },
    attendance: { en: "Attendance", hi: "उपस्थिति", "hi-Latn": "Attendance" },
    services: { en: "Services", hi: "सेवाएँ", "hi-Latn": "Services" },
    "services.categories": { en: "Categories", hi: "श्रेणियाँ", "hi-Latn": "Categories" },
    customers: { en: "Customers", hi: "ग्राहक", "hi-Latn": "Customers" },
    bookings: { en: "Bookings", hi: "बुकिंग", "hi-Latn": "Bookings" },
    billing: { en: "Billing", hi: "बिलिंग", "hi-Latn": "Billing" },
    accessControl: { en: "Access Control", hi: "एक्सेस कंट्रोल", "hi-Latn": "Access Control" },
    settings: { en: "Settings", hi: "सेटिंग्स", "hi-Latn": "Settings" },
    "gst.configuration": { en: "GST Configuration", hi: "जीएसटी कॉन्फ़िगरेशन", "hi-Latn": "GST Configuration" },
    leads: { en: "Leads", hi: "संभावित ग्राहक", "hi-Latn": "Leads" },
    advertisements: { en: "Advertisements", hi: "विज्ञापन", "hi-Latn": "Advertisements" },
    "reports.analytics": { en: "Reports & Analytics", hi: "रिपोर्ट और विश्लेषण", "hi-Latn": "Reports aur Analytics" },
    "reports.dashboard": { en: "Dashboard", hi: "डैशबोर्ड", "hi-Latn": "Dashboard" },
    "reports.staff": { en: "Staff", hi: "कर्मचारी", "hi-Latn": "Staff" },
    "reports.attendance": { en: "Attendance", hi: "उपस्थिति", "hi-Latn": "Attendance" },
    "reports.staffPerformance": { en: "Staff Performance", hi: "कर्मचारी प्रदर्शन", "hi-Latn": "Staff Performance" },
    "reports.services": { en: "Services", hi: "सेवाएँ", "hi-Latn": "Services" },
    "reports.inventory": { en: "Inventory", hi: "इन्वेंटरी", "hi-Latn": "Inventory" },
    "reports.lowStock": { en: "Low Stock", hi: "कम स्टॉक", "hi-Latn": "Stock Kam Hai" },
    "reports.outOfStock": { en: "Out of Stock", hi: "स्टॉक समाप्त", "hi-Latn": "Stock Khatam Hai" },
    "reports.stockMovement": { en: "Stock Movement", hi: "स्टॉक आवागमन", "hi-Latn": "Stock Movement" },
    "reports.inventoryConsumption": { en: "Inventory Consumption", hi: "इन्वेंटरी की खपत", "hi-Latn": "Inventory Khapat" },
    "reports.bookings": { en: "Bookings", hi: "बुकिंग", "hi-Latn": "Bookings" },
    "reports.customers": { en: "Customers", hi: "ग्राहक", "hi-Latn": "Customers" },
    "reports.customerSummary": { en: "Customer Summary", hi: "ग्राहक सारांश", "hi-Latn": "Customer Summary" },
    "reports.customerRetention": { en: "Customer Retention", hi: "ग्राहक बनाए रखना", "hi-Latn": "Customer Retention" },
    "reports.billing": { en: "Billing", hi: "बिलिंग", "hi-Latn": "Billing" },
    "reports.revenue": { en: "Revenue", hi: "राजस्व", "hi-Latn": "Revenue" },
    "reports.gst": { en: "GST", hi: "जीएसटी", "hi-Latn": "GST" },
    "reports.productSales": { en: "Product Sales", hi: "उत्पाद बिक्री", "hi-Latn": "Product Sales" },
    "reports.expenses": { en: "Expenses", hi: "खर्च", "hi-Latn": "Kharch" },
    "reports.branchPerformance": { en: "Branch Performance", hi: "शाखा प्रदर्शन", "hi-Latn": "Branch Performance" },
    "reports.couponsAndDiscounts": { en: "Coupons & Discounts", hi: "कूपन और छूट", "hi-Latn": "Coupons aur Discounts" },
    "reports.payments": { en: "Payments", hi: "भुगतान", "hi-Latn": "Payments" },
    "reports.subscriptions": { en: "Subscriptions", hi: "सब्सक्रिप्शन", "hi-Latn": "Subscriptions" },
    "reports.advertisements": { en: "Advertisements", hi: "विज्ञापन", "hi-Latn": "Advertisements" },
    "expenses.management": { en: "Expenses", hi: "खर्च", "hi-Latn": "Kharch" },
    "expenses.list": { en: "Expense List", hi: "खर्च की सूची", "hi-Latn": "Kharch List" },
    "expenses.add": { en: "Add Expense", hi: "खर्च जोड़ें", "hi-Latn": "Kharch Jodein" },
    "expenses.categories": { en: "Expense Categories", hi: "खर्च की श्रेणियाँ", "hi-Latn": "Kharch Categories" },
    "expenses.reports": { en: "Expense Reports", hi: "खर्च की रिपोर्ट", "hi-Latn": "Kharch Reports" },
    "payment.wallet": { en: "Payment & Wallet", hi: "भुगतान और वॉलेट", "hi-Latn": "Payment aur Wallet" },
    "payment.overview": { en: "Payment Overview", hi: "भुगतान अवलोकन", "hi-Latn": "Payment Overview" },
    "payment.payments": { en: "Payments", hi: "भुगतान", "hi-Latn": "Payments" },
    "payment.transactions": { en: "Payment Transactions", hi: "भुगतान लेन-देन", "hi-Latn": "Payment Transactions" },
    "payment.gateway": { en: "Payment Gateway", hi: "भुगतान गेटवे", "hi-Latn": "Payment Gateway" },
    "payment.payoutAccount": { en: "Payout Account", hi: "पेआउट खाता", "hi-Latn": "Payout Account" },
    "payment.refunds": { en: "Refunds", hi: "रिफंड", "hi-Latn": "Refunds" },
    "wallet.customer": { en: "Customer Wallet", hi: "ग्राहक वॉलेट", "hi-Latn": "Customer Wallet" },
    "wallet.overview": { en: "Wallet Overview", hi: "वॉलेट अवलोकन", "hi-Latn": "Wallet Overview" },
    "wallet.transactions": { en: "Wallet Transactions", hi: "वॉलेट लेन-देन", "hi-Latn": "Wallet Transactions" },
    "payment.bookingCommission": { en: "Booking Commission", hi: "बुकिंग कमीशन", "hi-Latn": "Booking Commission" },
    "payment.commissionTransactions": { en: "Commission Transactions", hi: "कमीशन लेन-देन", "hi-Latn": "Commission Transactions" },
    "payment.pendingSettlements": { en: "Pending Settlements", hi: "लंबित सेटलमेंट", "hi-Latn": "Pending Settlements" },
    "payment.settlementHistory": { en: "Settlement History", hi: "सेटलमेंट इतिहास", "hi-Latn": "Settlement History" },
    "payment.settlementSettings": { en: "Settlement Settings", hi: "सेटलमेंट सेटिंग्स", "hi-Latn": "Settlement Settings" },
    "payment.financialReports": { en: "Financial Reports", hi: "वित्तीय रिपोर्ट", "hi-Latn": "Financial Reports" },
    "payment.commissionSettings": { en: "Commission Settings", hi: "कमीशन सेटिंग्स", "hi-Latn": "Commission Settings" },
    "referral.management": { en: "Referral Management", hi: "रेफ़रल प्रबंधन", "hi-Latn": "Referral Management" },
    "referral.dashboard": { en: "Referral Dashboard", hi: "रेफ़रल डैशबोर्ड", "hi-Latn": "Referral Dashboard" },
    "referral.campaigns": { en: "Referral Campaigns", hi: "रेफ़रल अभियान", "hi-Latn": "Referral Campaigns" },
    "referral.all": { en: "All Referrals", hi: "सभी रेफ़रल", "hi-Latn": "Saare Referrals" },
    "referral.walletRewards": { en: "Wallet Rewards", hi: "वॉलेट रिवॉर्ड", "hi-Latn": "Wallet Rewards" },
    "referral.settings": { en: "Referral Settings", hi: "रेफ़रल सेटिंग्स", "hi-Latn": "Referral Settings" },
    "referral.customersAndCodes": { en: "Customers & Referral Codes", hi: "ग्राहक और रेफ़रल कोड", "hi-Latn": "Customers aur Referral Codes" },
    "referral.walletRedemptions": { en: "Wallet Redemptions", hi: "वॉलेट रिडेम्प्शन", "hi-Latn": "Wallet Redemptions" },
    "referral.reports": { en: "Referral Reports", hi: "रेफ़रल रिपोर्ट", "hi-Latn": "Referral Reports" },
    "review.management": { en: "Review Management", hi: "समीक्षा प्रबंधन", "hi-Latn": "Review Management" },
    coupons: { en: "Coupons", hi: "कूपन", "hi-Latn": "Coupons" },
    subscription: { en: "Subscription", hi: "सब्सक्रिप्शन", "hi-Latn": "Subscription" },
    "subscription.plans": { en: "Subscription Plans", hi: "सब्सक्रिप्शन प्लान", "hi-Latn": "Subscription Plans" },
    tracking: { en: "Tracking", hi: "ट्रैकिंग", "hi-Latn": "Tracking" },
    "tracking.overview": { en: "Tracking Overview", hi: "ट्रैकिंग अवलोकन", "hi-Latn": "Tracking Overview" },
    "tracking.userActivity": { en: "User Activity", hi: "यूज़र गतिविधि", "hi-Latn": "User Activity" },
    "tracking.loginSessions": { en: "Login Sessions", hi: "लॉगिन सत्र", "hi-Latn": "Login Sessions" },
    "tracking.menuUsage": { en: "Menu Usage", hi: "मेनू उपयोग", "hi-Latn": "Menu Usage" },
    "tracking.customerAppUsage": { en: "Customer App Usage", hi: "ग्राहक ऐप उपयोग", "hi-Latn": "Customer App Usage" },
    "tracking.vendor": { en: "Vendor Tracking", hi: "वेंडर ट्रैकिंग", "hi-Latn": "Vendor Tracking" },
    "tracking.staff": { en: "Staff Tracking", hi: "कर्मचारी ट्रैकिंग", "hi-Latn": "Staff Tracking" },
    "tracking.customers": { en: "Customer Tracking", hi: "ग्राहक ट्रैकिंग", "hi-Latn": "Customer Tracking" },
    "tracking.locationDevice": { en: "Location & Device", hi: "स्थान और डिवाइस", "hi-Latn": "Location aur Device" },
    "tracking.analytics": { en: "Tracking Analytics", hi: "ट्रैकिंग विश्लेषण", "hi-Latn": "Tracking Analytics" },
};

type MenuNode = Record<string, unknown>;

const localizeMenu = (
    menu: MenuNode,
    language: SupportedLanguage,
    parentKey?: string,
): MenuNode => {
    const translationKey = resolveMenuTranslationKey(menu, parentKey);
    const originalLabel = typeof menu.label === "string" ? menu.label : "";
    const knownTranslation = menuTranslations[translationKey as MenuTranslationKey];
    const label = knownTranslation?.[language] ?? originalLabel;
    const children = Array.isArray(menu.children)
        ? menu.children.map((child) =>
            child && typeof child === "object" && !Array.isArray(child)
                ? localizeMenu(child as MenuNode, language, translationKey)
                : child,
        )
        : menu.children;

    return {
        ...menu,
        ...(originalLabel ? { originalLabel } : {}),
        label,
        key: translationKey,
        translationKey,
        localizedLabel: label,
        ...(Array.isArray(menu.children) ? { children } : {}),
    };
};

export const localizeMenuTree = (menus: unknown, language: SupportedLanguage): unknown => {
    if (!Array.isArray(menus)) return menus;
    return menus.map((menu) =>
        menu && typeof menu === "object" && !Array.isArray(menu)
            ? localizeMenu(menu as MenuNode, language)
            : menu,
    );
};

export const getMenuTranslationReport = () => {
    const keys = [...new Set(Object.values(MENU_TRANSLATION_KEYS))];
    const locales = ["en", "hi", "hi-Latn"] as const;
    const missingKeys = Object.fromEntries(locales.map((language) => [
        language,
        keys.filter((key) => !menuTranslations[key]?.[language]),
    ]));
    return {
        totalMenuItems: keys.length,
        translatedMenuItems: Object.fromEntries(locales.map((language) => [
            language,
            keys.length - missingKeys[language].length,
        ])),
        missingKeys,
    };
};
