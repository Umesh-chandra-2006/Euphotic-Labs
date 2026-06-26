const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/dish_db';

const dishSchema = new mongoose.Schema({
  dishId: { type: String, required: true, unique: true },
  dishName: { type: String, required: true },
  imageUrl: { type: String, required: true },
  isPublished: { type: Boolean, default: true }
}, { 
  timestamps: true,
  // Ensure that output JSON includes dishId, dishName, imageUrl, isPublished clean mapping
  toJSON: {
    transform: (doc, ret) => {
      delete ret._id;
      delete ret.__v;
      delete ret.createdAt;
      delete ret.updatedAt;
      return ret;
    }
  }
});

const Dish = mongoose.model('Dish', dishSchema);

async function connectDB() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('MongoDB connected successfully to:', MONGODB_URI);
  } catch (error) {
    console.error('MongoDB connection error:', error);
    process.exit(1);
  }
}

async function seedDatabase(initialData) {
  try {
    const count = await Dish.countDocuments();
    if (count === 0) {
      console.log('Database is empty. Seeding database with initial dishes...');
      // Make sure the data is structured correctly
      const formattedData = initialData.map(dish => ({
        dishId: String(dish.dishId),
        dishName: dish.dishName,
        imageUrl: dish.imageUrl,
        isPublished: dish.isPublished !== undefined ? dish.isPublished : true
      }));
      await Dish.insertMany(formattedData);
      console.log(`Database seeded successfully with ${formattedData.length} dishes.`);
    } else {
      console.log('Database already has data. Skipping seed.');
    }
  } catch (error) {
    console.error('Error seeding database:', error);
  }
}

module.exports = {
  connectDB,
  Dish,
  seedDatabase
};
