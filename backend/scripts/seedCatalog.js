require('dotenv').config();
const prisma = require('../db/prisma');
const { isRemoteUrl } = require('../utils/imageUrls');
const {
  SEED_PRODUCTS,
  SEED_LOCATIONS,
  SEED_COUPONS,
  SEED_SETTINGS,
} = require('../data/catalogSeed');

async function seed() {
  console.log('Seeding catalog...');

  for (const p of SEED_PRODUCTS) {
    const weights = p.weights;
    const existing = await prisma.product.findUnique({ where: { id: p.id } });
    const update = {
      name: p.name,
      tag: p.tag,
      rating: p.rating,
      reviews: p.reviews,
      description: p.description,
      original_price: p.original_price,
      discount: p.discount,
      weights,
      default_weight: p.default_weight,
      pieces_note: p.pieces_note,
      origin: p.origin,
      season: p.season,
      shelf_life: p.shelf_life,
      storage: p.storage,
      certification: p.certification,
      sort_order: p.sort_order,
    };
    if (!existing?.image || !isRemoteUrl(existing.image)) {
      update.image = p.image;
    }
    const storedGallery = Array.isArray(existing?.gallery) ? existing.gallery : [];
    const galleryIsRemote = storedGallery.length > 0 && storedGallery.every(isRemoteUrl);
    if (!galleryIsRemote) {
      update.gallery = p.gallery;
    }

    await prisma.product.upsert({
      where: { id: p.id },
      create: {
        id: p.id,
        name: p.name,
        tag: p.tag,
        rating: p.rating,
        reviews: p.reviews,
        description: p.description,
        image: p.image,
        gallery: p.gallery,
        original_price: p.original_price,
        discount: p.discount,
        weights,
        default_weight: p.default_weight,
        pieces_note: p.pieces_note,
        origin: p.origin,
        season: p.season,
        shelf_life: p.shelf_life,
        storage: p.storage,
        certification: p.certification,
        sort_order: p.sort_order,
        active: true,
      },
      update,
    });
  }
  console.log(`  Products: ${SEED_PRODUCTS.length}`);

  for (const loc of SEED_LOCATIONS) {
    await prisma.deliveryLocation.upsert({
      where: { id: loc.id },
      create: { ...loc, active: true },
      update: loc,
    });
  }
  console.log(`  Locations: ${SEED_LOCATIONS.length}`);

  for (const c of SEED_COUPONS) {
    await prisma.coupon.upsert({
      where: { code: c.code },
      create: { ...c, active: true },
      update: { type: c.type, value: c.value, active: true },
    });
  }
  console.log(`  Coupons: ${SEED_COUPONS.length}`);

  await prisma.siteSettings.upsert({
    where: { id: SEED_SETTINGS.id },
    create: SEED_SETTINGS,
    update: {
      free_shipping_min: SEED_SETTINGS.free_shipping_min,
      shipping_fee: SEED_SETTINGS.shipping_fee,
      top_banner: SEED_SETTINGS.top_banner,
    },
  });
  console.log('  Site settings: OK');
  console.log('Catalog seed complete.');
}

seed()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
