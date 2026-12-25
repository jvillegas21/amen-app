module.exports = {
  name: 'boot-signed-out',
  async run({ page, screenshot }) {
    await page.getByText('Welcome to Amen').waitFor();
    await screenshot('welcome');
  },
};
