require('dotenv').config();
const prisma = require('../db/prisma');
const { isRemoteUrl } = require('../utils/imageUrls');
const {
  SEED_PRODUCTS,
  SEED_LOCATIONS,
  SEED_COUPONS,
  SEED_SETTINGS,
  SEED_HERO_SLIDES,
  SEED_CORP_SLIDES,
  SEED_HOUSING_SLIDES,
  SEED_APARTMENTS_SLIDES,
  SEED_PAGE_HEROES,
  SEED_GIFT_PACKAGES,
  SEED_GIFT_AUDIENCES,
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

  for (const slide of [...SEED_HERO_SLIDES, ...SEED_CORP_SLIDES, ...SEED_HOUSING_SLIDES, ...SEED_APARTMENTS_SLIDES]) {
    await prisma.heroSlide.upsert({
      where: { id: slide.id },
      create: { ...slide, active: true },
      update: {
        image: slide.image,
        title: slide.title,
        link: slide.link,
        alt: slide.alt,
        page: slide.page || 'home',
        sort_order: slide.sort_order,
      },
    });
  }
  console.log(`  Hero banners: ${SEED_HERO_SLIDES.length}`);
  console.log(`  Corporate banners: ${SEED_CORP_SLIDES.length}`);
  console.log(`  Housing banners: ${SEED_HOUSING_SLIDES.length}`);
  console.log(`  Apartments banners: ${SEED_APARTMENTS_SLIDES.length}`);

  for (const hero of SEED_PAGE_HEROES) {
    await prisma.pageHero.upsert({
      where: { id: hero.id },
      create: hero,
      update: hero,
    });
  }
  console.log(`  Page copy: ${SEED_PAGE_HEROES.length}`);

  for (const pkg of SEED_GIFT_PACKAGES) {
    await prisma.giftPackage.upsert({
      where: { id: pkg.id },
      create: { ...pkg, active: true },
      update: {
        name: pkg.name,
        price: pkg.price,
        features: pkg.features,
        featured: pkg.featured,
        product_id: pkg.product_id,
        sort_order: pkg.sort_order,
      },
    });
  }
  console.log(`  Gift packages: ${SEED_GIFT_PACKAGES.length}`);

  for (const aud of SEED_GIFT_AUDIENCES) {
    await prisma.giftAudience.upsert({
      where: { id: aud.id },
      create: { ...aud, active: true },
      update: {
        name: aud.name,
        description: aud.description,
        image: aud.image,
        link: aud.link,
        cta: aud.cta,
        featured: aud.featured,
        sort_order: aud.sort_order,
      },
    });
  }
  console.log(`  Gift audiences: ${SEED_GIFT_AUDIENCES.length}`);
  console.log('Catalog seed complete.');
}

seed()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
