// Expense categories with subcategories
export const EXPENSE_CATEGORIES = {
    food: {
        subcategories: ['groceries', 'restaurants', 'fast_food', 'coffee', 'food_delivery'],
    },

    transport: {
        subcategories: [
            'public_transport',
            'taxi',
            'fuel',
            'vehicle_rent',
            'parking',
            'vehicle_repair',
            'vehicle_insurance',
            'tolls',
        ],
    },

    housing: {
        subcategories: ['rent', 'mortgage', 'utilities', 'home_maintenance', 'furnishing'],
    },

    digital: {
        subcategories: ['internet', 'mobile', 'subscriptions', 'software'],
    },

    shopping: {
        subcategories: ['clothing', 'electronics', 'home_goods', 'personal_items', 'gifts'],
    },

    lifestyle: {
        subcategories: ['cinema', 'events', 'concerts', 'games', 'nightlife'],
    },

    personal_care: {
        subcategories: [
            'haircut',
            'spa',
            'massage',
            'beauty_services',
            'hygiene',
            'skincare',
            'cosmetics',
        ],
    },

    sports: {
        subcategories: ['subscription', 'coach', 'equipment'],
    },

    health: {
        subcategories: ['medical', 'pharmacy', 'dental', 'health_insurance'],
    },

    travel: {
        subcategories: ['flights', 'accommodation', 'activities', 'visa', 'insurance'],
    },

    education: {
        subcategories: ['online_courses', 'books', 'tutoring', 'certification'],
    },

    finance: {
        subcategories: [
            'fees',
            'taxes',
            'loans',
            'investments',
            'crypto',
            'currency_exchange',
            'cash_withdrawal',
            'transfers',
        ],
    },

    pets: {
        subcategories: ['pet_food', 'vet', 'pet_items'],
    },

    other: {
        subcategories: [],
    },
} as const;

export type ExpenseCategory = keyof typeof EXPENSE_CATEGORIES;

export const EXPENSE_CATEGORY_KEYS = Object.keys(EXPENSE_CATEGORIES) as ExpenseCategory[];

export const DEFAULT_EXPENSE_CATEGORY: ExpenseCategory = 'other';

export type ExpenseSubcategory<T extends ExpenseCategory = ExpenseCategory> =
    (typeof EXPENSE_CATEGORIES)[T]['subcategories'][number];

/**
 * Merchant and brand names the category search also matches (#1161, EXP-077): language-neutral, so
 * they live here; translated synonyms are `expenses.modal.subcategoryKeywords` in `group.json`.
 * Searched but never shown.
 */
export const EXPENSE_SUBCATEGORY_KEYWORDS: Record<ExpenseSubcategory, readonly string[]> = {
    groceries: ['walmart', 'lidl', 'aldi', 'tesco', 'carrefour', 'costco', 'auchan'],
    restaurants: [],
    fast_food: ["mcdonald's", 'kfc', 'burger king', 'subway', "domino's"],
    coffee: ['starbucks', 'costa', 'dunkin', 'tim hortons'],
    food_delivery: ['uber eats', 'deliveroo', 'doordash', 'glovo', 'wolt'],
    public_transport: [],
    taxi: ['uber', 'bolt', 'lyft', 'yandex go'],
    fuel: ['shell', 'bp', 'esso', 'lukoil'],
    vehicle_rent: ['hertz', 'sixt', 'avis', 'europcar'],
    parking: [],
    vehicle_repair: [],
    vehicle_insurance: [],
    tolls: [],
    rent: [],
    mortgage: [],
    utilities: [],
    home_maintenance: [],
    furnishing: ['ikea'],
    internet: [],
    mobile: ['vodafone', 't-mobile', 'mts', 'beeline'],
    subscriptions: ['netflix', 'spotify', 'youtube premium', 'disney+', 'apple music', 'hbo'],
    software: ['adobe', 'microsoft 365', 'icloud', 'google one', 'dropbox'],
    clothing: ['zara', 'uniqlo', 'h&m', 'mango'],
    electronics: ['apple store', 'samsung', 'media markt', 'best buy'],
    home_goods: [],
    personal_items: [],
    gifts: [],
    cinema: [],
    events: ['ticketmaster'],
    concerts: [],
    games: ['steam', 'playstation', 'xbox', 'nintendo'],
    nightlife: [],
    haircut: [],
    spa: [],
    massage: [],
    beauty_services: [],
    hygiene: [],
    skincare: [],
    cosmetics: ['sephora'],
    subscription: [],
    coach: [],
    equipment: ['decathlon', 'nike', 'adidas'],
    medical: [],
    pharmacy: [],
    dental: [],
    health_insurance: [],
    flights: ['ryanair', 'easyjet', 'wizz air', 'lufthansa', 'emirates', 'aeroflot'],
    accommodation: ['airbnb', 'booking.com', 'hilton', 'marriott'],
    activities: ['getyourguide', 'tripadvisor'],
    visa: [],
    insurance: [],
    online_courses: ['coursera', 'udemy', 'skillbox'],
    books: ['kindle', 'audible', 'litres'],
    tutoring: ['preply'],
    certification: ['ielts', 'toefl'],
    fees: [],
    taxes: [],
    loans: [],
    investments: ['interactive brokers', 'robinhood', 'etoro'],
    crypto: ['binance', 'coinbase', 'kraken'],
    currency_exchange: ['wise'],
    cash_withdrawal: [],
    transfers: ['paypal', 'wise', 'revolut', 'western union', 'venmo', 'zelle'],
    pet_food: ['royal canin', 'purina'],
    vet: [],
    pet_items: ['zooplus'],
};

/** Whether `value` is a subcategory key (`Object.entries` widens keys to `string`). */
export const isExpenseSubcategory = (value: string): value is ExpenseSubcategory =>
    Object.prototype.hasOwnProperty.call(EXPENSE_SUBCATEGORY_KEYWORDS, value);
