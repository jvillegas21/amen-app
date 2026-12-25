/**
 * A failed sign-in keeps the form and what was typed and says why, the reset
 * link can be requested, and the right password then opens Home.
 */
module.exports = {
  name: 'auth-sign-in',
  setup(mock) {
    mock.setTable('profiles', [mock.profile]);
    mock.handle('POST', /\/auth\/v1\/token$/, (request) =>
      request.body.password === 'correct horse battery'
        ? { status: 200, body: mock.session() }
        : {
            status: 400,
            body: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' },
          }
    );
  },
  async run({ page, mock, screenshot }) {
    // Screens lower in the stack stay in the page: the top one comes last
    const button = (name) => page.getByRole('button', { name, exact: true }).last();
    const field = (label) => page.getByLabel(label, { exact: true }).last();

    await page.getByText('Amen', { exact: true }).waitFor();
    await button('I already have an account').click();
    await page.getByText('Welcome back').waitFor();
    await screenshot('form');

    await field('Email').fill(mock.user.email);
    await field('Password').fill('wrong horse');
    await button('Sign in').click();
    await page.getByText(/do not match/).waitFor();
    if ((await field('Email').inputValue()) !== mock.user.email) {
      throw new Error('the email field was cleared after a failed sign-in');
    }
    if ((await field('Password').inputValue()) !== 'wrong horse') {
      throw new Error('the password field was cleared after a failed sign-in');
    }
    await screenshot('error');

    await button('Forgot password?').click();
    await page.getByText('Reset your password').waitFor();
    await field('Email').fill(mock.user.email);
    await screenshot('forgot');
    await button('Send reset link').click();
    await page.getByText('Check your email').waitFor();
    await screenshot('forgot-sent');

    await button('Back to sign in').click();
    await page.getByText('Welcome back').waitFor();
    await field('Password').fill('correct horse battery');
    await button('Sign in').click();
    await page.getByText('Following').first().waitFor();
  },
};
