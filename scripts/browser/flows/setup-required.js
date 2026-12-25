module.exports = {
  name: 'setup-required',
  configured: false,
  async run({ page, screenshot }) {
    await page.getByText('Setup required').waitFor();
    await screenshot('screen');
  },
};
