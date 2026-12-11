const JWT_SECRET = process.env.JWT_SECRET;

if (typeof JWT_SECRET !== 'string' || JWT_SECRET.trim().length < 32) {
  throw new Error(
    'Konfigurasi JWT_SECRET wajib disetel di environment variable dengan panjang minimal 32 karakter.'
  );
}

const JWT_EXPIRES_IN = '24h';

module.exports = {
  JWT_SECRET,
  JWT_EXPIRES_IN,
};
