-- The owner's decision of 23.12.2026: Telegram's payment window names the monthly card as the game does.
-- Only the title changes; the price, contents, availability and existing orders stay as they are.
update vvr.stars_offers set title='Месячная карта · 30 дней' where sku='edition-vip' and title='VIP на 30 дней';
