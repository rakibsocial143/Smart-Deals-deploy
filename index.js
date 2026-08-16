const express = require("express");
const cors = require("cors");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const jwt = require("jsonwebtoken");
const { initializeApp, cert } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
require("dotenv").config();

const app = express();

const port = process.env.PORT || 3000;

/* =========================
   MIDDLEWARE
========================= */

app.use(
  cors({
    origin: true,
    credentials: true,
  }),
);

app.use(express.json());

const dns = require("dns");
dns.setServers(["8.8.8.8", "1.1.1.1"]);

/* =========================
   FIREBASE ADMIN
========================= */

try {
  const decoded = Buffer.from(
    process.env.FIREBASE_SERVICE_KEY,
    "base64",
  ).toString("utf8");

  const serviceAccount = JSON.parse(decoded);

  initializeApp({
    credential: cert(serviceAccount),
  });

  console.log("Firebase Admin initialized successfully");
} catch (error) {
  console.error("Firebase Admin initialization failed:", error.message);
}

/* =========================
   FIREBASE TOKEN VERIFY
========================= */

const verifyFirebaseToken = async (req, res, next) => {
  try {
    const authorization = req.headers.authorization;

    if (!authorization) {
      return res.status(401).send({
        message: "Unauthorized access",
      });
    }

    const token = authorization.split(" ")[1];

    if (!token) {
      return res.status(401).send({
        message: "Unauthorized access",
      });
    }

    const decoded = await getAuth().verifyIdToken(token);

    req.token_email = decoded.email;

    next();
  } catch (error) {
    console.error("Firebase token verification failed:", error.message);

    return res.status(401).send({
      message: "Unauthorized access",
    });
  }
};

/* =========================
   JWT TOKEN
========================= */

const verifyJWTToken = (req, res, next) => {
  try {
    const authorization = req.headers.authorization;

    if (!authorization) {
      return res.status(401).send({
        message: "Unauthorized access",
      });
    }

    const token = authorization.split(" ")[1];

    if (!token) {
      return res.status(401).send({
        message: "Unauthorized access",
      });
    }

    jwt.verify(token, process.env.JWT_SECRET, (error, decoded) => {
      if (error) {
        return res.status(401).send({
          message: "Unauthorized access",
        });
      }

      req.token_email = decoded.email;

      next();
    });
  } catch (error) {
    console.error("JWT verification error:", error.message);

    return res.status(401).send({
      message: "Unauthorized access",
    });
  }
};

/* =========================
   MONGODB
========================= */

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.n6kwrng.mongodb.net/?appName=Cluster0`;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

/* =========================
   DATABASE
========================= */

let productsCollection;
let bidsCollection;
let usersCollection;

/* =========================
   RUN SERVER
========================= */

async function run() {
  try {
    await client.connect();

    const db = client.db("smart_db");

    productsCollection = db.collection("products");
    bidsCollection = db.collection("bids");
    usersCollection = db.collection("users");

    console.log("MongoDB connected successfully");

    /* =========================
       ROOT API
    ========================= */

    app.get("/", (req, res) => {
      res.send("Hello Smart Deals Server");
    });

    /* =========================
       JWT API
    ========================= */

    app.post("/getToken", async (req, res) => {
      try {
        const loggedUser = req.body;

        if (!loggedUser?.email) {
          return res.status(400).send({
            message: "Email is required",
          });
        }

        const token = jwt.sign(loggedUser, process.env.JWT_SECRET, {
          expiresIn: "1h",
        });

        res.send({
          token,
        });
      } catch (error) {
        console.error("JWT creation error:", error);

        res.status(500).send({
          message: "Failed to create token",
        });
      }
    });

    /* =========================
       USERS
    ========================= */

    app.post("/users", async (req, res) => {
      try {
        const newUser = req.body;

        if (!newUser?.email) {
          return res.status(400).send({
            message: "Email is required",
          });
        }

        const query = {
          email: newUser.email,
        };

        const existingUser = await usersCollection.findOne(query);

        if (existingUser) {
          return res.send({
            message: "User already exists",
          });
        }

        const result = await usersCollection.insertOne(newUser);

        res.send(result);
      } catch (error) {
        console.error("Create user error:", error);

        res.status(500).send({
          message: "Failed to create user",
        });
      }
    });

    /* =========================
       GET USERS
    ========================= */

    app.get("/users", async (req, res) => {
      try {
        const result = await usersCollection.find().toArray();

        res.send(result);
      } catch (error) {
        console.error("Get users error:", error);

        res.status(500).send({
          message: "Failed to get users",
        });
      }
    });

    /* =========================
       GET PRODUCTS
    ========================= */

    app.get("/products", async (req, res) => {
      try {
        const email = req.query.email;

        const query = {};

        if (email) {
          query.email = email;
        }

        const result = await productsCollection.find(query).toArray();

        res.send(result);
      } catch (error) {
        console.error("Get products error:", error);

        res.status(500).send({
          message: "Failed to get products",
        });
      }
    });

    /* =========================
       SEARCH PRODUCTS
    ========================= */

    app.get("/search-product", async (req, res) => {
      try {
        const search = req.query.search || "";

        const query = {
          title: {
            $regex: search,
            $options: "i",
          },
        };

        const result = await productsCollection.find(query).toArray();

        res.send(result);
      } catch (error) {
        console.error("Search product error:", error);

        res.status(500).send({
          message: "Failed to search products",
        });
      }
    });

    /* =========================
       LATEST PRODUCTS
    ========================= */

    app.get("/latest-product", async (req, res) => {
      try {
        const result = await productsCollection
          .find()
          .sort({ created_at: -1 })
          .limit(6)
          .toArray();

        res.send(result);
      } catch (error) {
        console.error("Latest products error:", error);

        res.status(500).send({
          message: "Failed to get latest products",
        });
      }
    });

    /* =========================
       GET SINGLE PRODUCT
    ========================= */

    app.get("/products/:id", async (req, res) => {
      try {
        const id = req.params.id;

        let result = null;

        // First try ObjectId
        if (ObjectId.isValid(id)) {
          result = await productsCollection.findOne({
            _id: new ObjectId(id),
          });
        }

        // If not found, try string ID
        if (!result) {
          result = await productsCollection.findOne({
            _id: id,
          });
        }

        if (!result) {
          return res.status(404).send({
            message: "Product not found",
          });
        }

        res.send(result);
      } catch (error) {
        console.error("Get single product error:", error);

        res.status(500).send({
          message: "Failed to get product",
        });
      }
    });

    /* =========================
       CREATE PRODUCT
    ========================= */

    app.post("/products", verifyFirebaseToken, async (req, res) => {
      try {
        const newProduct = req.body;

        if (!newProduct) {
          return res.status(400).send({
            message: "Product data is required",
          });
        }

        // Make sure logged-in user owns the request
        if (newProduct.email && newProduct.email !== req.token_email) {
          return res.status(403).send({
            message: "Forbidden access",
          });
        }

        const result = await productsCollection.insertOne(newProduct);

        res.send(result);
      } catch (error) {
        console.error("Create product error:", error);

        res.status(500).send({
          message: "Failed to create product",
        });
      }
    });

    /* =========================
       UPDATE PRODUCT
    ========================= */

    app.patch("/updateMyproduct/:id", verifyFirebaseToken, async (req, res) => {
      try {
        const id = req.params.id;
        const upProduct = req.body;

        if (!ObjectId.isValid(id)) {
          return res.status(400).send({
            message: "Invalid product ID",
          });
        }

        const productId = new ObjectId(id);

        // Check existing product
        const existingProduct = await productsCollection.findOne({
          _id: productId,
        });

        if (!existingProduct) {
          return res.status(404).send({
            message: "Product not found",
          });
        }

        // Check ownership
        if (
          existingProduct.email &&
          existingProduct.email !== req.token_email
        ) {
          return res.status(403).send({
            message: "Forbidden access",
          });
        }

        const update = {
          $set: {
            created_at: upProduct.created_at,
            image: upProduct.image,
            price_max: upProduct.price_max,
            price_min: upProduct.price_min,
            title: upProduct.title,
          },
        };

        const result = await productsCollection.updateOne(
          {
            _id: productId,
          },
          update,
        );

        res.send(result);
      } catch (error) {
        console.error("Update product error:", error);

        res.status(500).send({
          message: "Failed to update product",
        });
      }
    });

    /* =========================
       DELETE PRODUCT
    ========================= */

    app.delete("/products/:id", verifyFirebaseToken, async (req, res) => {
      try {
        const id = req.params.id;

        if (!ObjectId.isValid(id)) {
          return res.status(400).send({
            message: "Invalid product ID",
          });
        }

        const productId = new ObjectId(id);

        const product = await productsCollection.findOne({
          _id: productId,
        });

        if (!product) {
          return res.status(404).send({
            message: "Product not found",
          });
        }

        // Ownership check
        if (product.email && product.email !== req.token_email) {
          return res.status(403).send({
            message: "Forbidden access",
          });
        }

        const result = await productsCollection.deleteOne({
          _id: productId,
        });

        res.send(result);
      } catch (error) {
        console.error("Delete product error:", error);

        res.status(500).send({
          message: "Failed to delete product",
        });
      }
    });

    /* =========================
       GET BIDS FOR A PRODUCT
    ========================= */

    app.get("/products/bids/:id", async (req, res) => {
      try {
        const id = req.params.id;

        const query = {
          productId: id,
        };

        const result = await bidsCollection
          .find(query)
          .sort({ bid_price: -1 })
          .toArray();

        res.send(result);
      } catch (error) {
        console.error("Get product bids error:", error);

        res.status(500).send({
          message: "Failed to get product bids",
        });
      }
    });

    /* =========================
       GET MY BIDS
    ========================= */

    app.get("/bids", verifyFirebaseToken, async (req, res) => {
      try {
        const email = req.query.email;

        if (!email) {
          return res.status(400).send({
            message: "Email is required",
          });
        }

        // User can only see own bids
        if (email !== req.token_email) {
          return res.status(403).send({
            message: "Forbidden access",
          });
        }

        const query = {
          buyer_email: email,
        };

        const result = await bidsCollection
          .find(query)
          .sort({ bid_price: -1 })
          .toArray();

        res.send(result);
      } catch (error) {
        console.error("Get bids error:", error);

        res.status(500).send({
          message: "Failed to get bids",
        });
      }
    });

    /* =========================
       CREATE BID
    ========================= */

    app.post("/bids", verifyFirebaseToken, async (req, res) => {
      try {
        const newBid = req.body;

        if (!newBid) {
          return res.status(400).send({
            message: "Bid data is required",
          });
        }

        // Make sure buyer email matches Firebase user
        if (newBid.buyer_email && newBid.buyer_email !== req.token_email) {
          return res.status(403).send({
            message: "Forbidden access",
          });
        }

        const result = await bidsCollection.insertOne(newBid);

        res.send(result);
      } catch (error) {
        console.error("Create bid error:", error);

        res.status(500).send({
          message: "Failed to create bid",
        });
      }
    });

    /* =========================
       DELETE BID
    ========================= */

    app.delete("/bids/:id", verifyFirebaseToken, async (req, res) => {
      try {
        const id = req.params.id;

        if (!ObjectId.isValid(id)) {
          return res.status(400).send({
            message: "Invalid bid ID",
          });
        }

        const bidId = new ObjectId(id);

        const bid = await bidsCollection.findOne({
          _id: bidId,
        });

        if (!bid) {
          return res.status(404).send({
            message: "Bid not found",
          });
        }

        // Ownership check
        if (bid.buyer_email && bid.buyer_email !== req.token_email) {
          return res.status(403).send({
            message: "Forbidden access",
          });
        }

        const result = await bidsCollection.deleteOne({
          _id: bidId,
        });

        res.send(result);
      } catch (error) {
        console.error("Delete bid error:", error);

        res.status(500).send({
          message: "Failed to delete bid",
        });
      }
    });

    /* =========================
       MONGODB PING
    ========================= */

    await client.db("admin").command({
      ping: 1,
    });

    console.log("Pinged MongoDB successfully!");
  } catch (error) {
    console.error("MongoDB connection error:", error);
  }
}

run();

/* =========================
   VERCEL EXPORT
========================= */

module.exports = app;

/* =========================
   LOCAL SERVER
========================= */

if (process.env.NODE_ENV !== "production") {
  app.listen(port, () => {
    console.log(`Smart Deals server running on port ${port}`);
  });
}
