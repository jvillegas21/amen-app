module.exports = {
  name: 'boot-unreachable',
  signedIn: true,
  setup(mock) {
    mock.setTable('profiles', [mock.profile]);
    mock.setHanging(true);
  },
  async run({ page, mock, screenshot }) {
    const retry = page.getByRole('button', { name: 'Retry' });
    await retry.waitFor({ timeout: 8000 });
    await screenshot('retry');

    mock.setHanging(false);
    await retry.click();
    await retry.waitFor({ state: 'hidden' });
    await page.getByText('Following').first().waitFor();
    await screenshot('recovered');
  },
};
