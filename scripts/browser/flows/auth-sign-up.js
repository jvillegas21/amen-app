/**
 * A new user signs up, confirms the email (one wrong code first), goes through
 * onboarding with "Not now" on both permissions, and lands on Home.
 */
module.exports = {
  name: 'auth-sign-up',
  setup(mock) {
    // A fresh row per run: the flow changes it
    const profile = { ...mock.profile, onboarding_completed: false };
    mock.setTable('profiles', [profile]);
    mock.handle('PATCH', /\/rest\/v1\/profiles$/, (request) => ({
      status: 200,
      body: Object.assign(profile, request.body),
    }));

    // Email confirmation is on: sign-up answers with a user and no session
    mock.handle('POST', /\/auth\/v1\/signup$/, () => ({ status: 200, body: mock.user }));
    let attempts = 0;
    mock.handle('POST', /\/auth\/v1\/verify$/, () =>
      ++attempts === 1
        ? {
            status: 403,
            body: { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' },
          }
        : { status: 200, body: mock.session() }
    );
  },
  async run({ page, mock, screenshot }) {
    // Screens lower in the stack stay in the page: the top one comes last
    const button = (name) => page.getByRole('button', { name, exact: true }).last();
    const field = (label) => page.getByLabel(label, { exact: true }).last();

    await page.getByText('Amen', { exact: true }).waitFor();
    await page.getByText('Answered', { exact: true }).waitFor();
    // The three steps fade in one after another
    await page.waitForTimeout(1000);
    await screenshot('welcome');

    await button('Get started').click();
    await page.getByText('Create your account').waitFor();
    await button('Create account').click();
    await page.getByText('Enter your name.').waitFor();
    await screenshot('sign-up-errors');

    await field('Name').fill('Sam Rivera');
    await field('Email').fill(mock.user.email);
    await field('Password').fill('correct horse battery');
    await page.getByText('Enter your name.').waitFor({ state: 'hidden' });
    await screenshot('sign-up');
    await button('Create account').click();

    await page.getByText('Check your email').waitFor();
    // The same words whether or not the address already has an account
    await page.getByText(/can be used for a new account/).waitFor();
    await field('6-digit code').fill('000000');
    await button('Confirm email').click();
    await page.getByText(/wrong or has expired/).waitFor();
    if ((await field('6-digit code').inputValue()) !== '000000') {
      throw new Error('the code field was cleared after a failed confirmation');
    }
    await screenshot('verify-error');
    await field('6-digit code').fill('123456');
    await button('Confirm email').click();

    await page.getByText('How Amen works').waitFor();
    await screenshot('onboarding');
    await button('Continue').click();

    await page.getByText('Set up your profile').waitFor();
    await screenshot('profile');
    await button('Continue').click();

    await page.getByText('See prayers near you').waitFor();
    await screenshot('location');
    await button('Not now').click();

    await page.getByText('Know when someone prays for you').waitFor();
    await screenshot('notifications');
    await button('Not now').click();

    await page.getByText('Following').first().waitFor();
    await screenshot('home');
  },
};
