// Runs before any test file imports the app, so config/env.ts sees these values.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.MONGODB_URI_TEST ?? 'mongodb://127.0.0.1:27017/green_hands_test';
process.env.PAYMENTS_PROVIDER = 'mock';
process.env.EMAIL_TRANSPORT = 'console';
process.env.JWT_SECRET = 'test-secret-not-for-production';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'test-password';
process.env.FRONTEND_URL = 'http://localhost:3000';
process.env.API_URL = 'http://localhost:4000';
process.env.TAX_RATE = '0.06';
