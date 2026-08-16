const express = require("express");
const app = express();
const cors = require("cors");
const port = process.env.PORT || 3000;
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
require("dotenv").config();

// jwt web install

const jwt = require("jsonwebtoken");

const { initializeApp, cert } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");


// index.js
const decoded = Buffer.from(process.env.FIREBASE_SERVICE_KEY, "base64").toString("utf8");
const serviceAccount = JSON.parse(decoded);

// const serviceAccount = require("./smart-deals-again-SDK-KEY.json");

initializeApp({
  credential: cert(serviceAccount),
});

// initializeApp({
//   credential: cert({
//     projectId: process.env.FIREBASE_PROJECT_ID,
//     clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
//     privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
//   }),
// });


const dns = require("dns");
dns.setServers(["8.8.8.8", "1.1.1.1"]);

// Meddile ware
app.use(cors());
app.use(express.json());

const verifyFireBaseToken = async (req, res, next) => {
  const authorization = req.headers.authorization;
  if (!authorization) {
    return res.status(401).send({ message: "unauthorized access" });
  }
  const token = authorization.split(" ")[1];
  try {
    const decoded = await getAuth().verifyIdToken(token);
    console.log("inside token", decoded);
    req.token_email = decoded.email;
    next();
  } catch {
    return res.status(401).send({ message: "unauthorized access" });
  }
};

// const logger = (req, res, next) => {
//   console.log("logging info");
//   next();
// };

// const verifyFireBaseToken = async (req, res, next) => {
//   const authorization = req.headers.authorization;
//   if (!authorization) {
//     return res.status(401).send({ message: "unauthorizad access" });
//   }

//   const token = authorization.split(" ")[1];
//   if (!token) {
//     return res.status(401).send({ message: "unauthorizad access" });
//   }

//   try {
//     const decoded = await getAuth().verifyIdToken(token);
//     console.log("inside token", decoded);
//     req.token_email = decoded.email;
//     next();
//   } catch {
//     return res.status(401).send({ message: "unauthorizad access" });
//   }
// };

// const verifyJWTToken = (req, res, next) => {

//   const authorization = req.headers.authorization;

//   if (!authorization) {
//     return res.status(401).send({ message: 'unauthorized access' });
//   }

//   const token = authorization.split(' ')[1];

//   if (!token) {
//     return res.status(401).send({ message: 'unauthorized access' });
//   }

//   jwt.verify(token, process.env.JWT_SECRET, (error, decoded) => {
//     if (error) {
//       return res.status(401).send({ message: 'unauthorized access' });
//     }
//     req.token_email = decoded.email;
//     next();
//   });
// };

// uri password: XRcJNCKJsz9zQZy1 username: smartdb
// const uri = "mongodb+srv://smartdb:XRcJNCKJsz9zQZy1@cluster0.n6kwrng.mongodb.net/?appName=Cluster0";
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.n6kwrng.mongodb.net/?appName=Cluster0`;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    await client.connect();

    const db = client.db("smart_db");
    const productsCollection = db.collection("products");
    const bidsCollection = db.collection("bids");
    const usersCollection = db.collection("users");

    // jwt related apis
    app.post("/getToken", async (req, res) => {
      const loggedUser = req.body;
      const token = jwt.sign(loggedUser, process.env.JWT_SECRET, {
        expiresIn: "1h",
      });
      res.send({ token: token });
    });

    // usrs apis
    app.post("/users", async (req, res) => {
      const newUser = req.body;

      const email = req.body.email;
      const query = { email: email };
      const existingUser = await usersCollection.findOne(query);
      if (existingUser) {
        res.send("users already existing do not need to add");
      } else {
        const result = await usersCollection.insertOne(newUser);
        res.send(result);
      }
    });

    // Products API
    app.get("/products", async (req, res) => {
      const email = req.query.email;
      const query = {};
      if (email) {
        query.email = email;
      }

      const cursor = productsCollection.find(query);
      const result = await cursor.toArray();
      res.send(result);
    });

    // search products functions
    app.get("/search-product", async (req, res) => {
      const search = req.query.search;

      const query = {
            title: {
              $regex: search,
              $options: "i",
            },
      };
      const result = await productsCollection.find(query).toArray();
      res.send(result);
    });

    app.get("/latest-product", async (req, res) => {
      const cursor = productsCollection.find().sort({ created_at: 1 }).limit(6);
      const result = await cursor.toArray();
      res.send(result);
    });

    // app.get("/products/:id", async (req, res) => {
    //   const id = req.params.id;
    //   const query = { _id: id };
    //   const result = await productsCollection.findOne(query);
    //   res.send(result);
    // });
    app.get("/products/:id", async (req, res) => {
      const id = req.params.id;
      let result = await productsCollection.findOne({ _id: id });
      if (!result && ObjectId.isValid(id)) {
        result = await productsCollection.findOne({ _id: new ObjectId(id) });
      }
      res.send(result);
    });

    app.post("/products", verifyFireBaseToken, async (req, res) => {
      console.log("headers in the post:", req.headers);
      const newProduct = req.body;
      const result = await productsCollection.insertOne(newProduct);
      res.send(result);
    });

    app.patch("/updateMyproduct/:id", async (req, res) => {
      const id = req.params.id;
      const upProduct = req.body;
      const query = { _id: new ObjectId(id) };
      const update = {
        $set: {
          created_at: upProduct.created_at,
          image: upProduct.image,
          price_max: upProduct.price_max,
          price_min: upProduct.price_min,
          title: upProduct.title,
        },
      };

      const result = await productsCollection.updateOne(query, update);
      res.send(result);
    });

    app.delete("/products/:id", async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await productsCollection.deleteOne(query);
      res.send(result);
    });

    // bids related api make
    app.get("/bids", verifyFireBaseToken, async (req, res) => {
      const email = req.query.email;
      const query = {};
      if (email) {
        query.buyer_email = email;
        if (email !== req.token_email) {
          return res.status(403).send({ message: "forbidden access" });
        }
      }

      const cursor = bidsCollection.find(query);
      const result = await cursor.toArray();
      res.send(result);
    });

    // app.get('/bids',verifyFireBaseToken, async (req, res) => {
    //   const email = req.query.email;
    //   const query = {};
    //   if(email){
    //     query.buyer_email = email;
    //     if(email !== req.token_email){
    //       return res.status(403).send({message: 'forbidden access'})
    //     }
    //   };

    //   // verify user have access to see this data
    //   // if(email !== req.token_email){
    //   //   return res.status(403).send({message: 'forbidden access'})
    //   // }

    //   const cursor = bidsCollection.find(query);
    //   const result = await cursor.toArray();
    //   res.send(result);

    // })

    // app.get('/bids' , logger, verifyFireBaseToken, async ( req, res ) => {

    //   console.log('headers: ',req)
    //   const email = req.query.email;
    //   const query = {};
    //   if(email){
    //     if(email !== req.user_email){
    //       return res.status(403).send({message: "forbiden access"})
    //     }
    //     query.buyer_email = email;
    //   }
    //   const cursor = bidsCollection.find(query);
    //   const result = await cursor.toArray();
    //   res.send(result);
    // })

    app.get("/products/bids/:id", async (req, res) => {
      const id = req.params.id;
      const query = { productId: id };
      const cursor = bidsCollection.find(query).sort({ bid_price: -1 });
      const result = await cursor.toArray();
      res.send(result);
    });

    app.get("/bids", async (req, res) => {
      const email = req.query.email;
      const query = {};

      if (query.email) {
        query.buyer_email = email;
      }

      const cursor = bidsCollection.find(query).sort({ bid_price: -1 });
      const result = await cursor.toArray();
      res.send(result);
    });

    app.post("/bids", async (req, res) => {
      const newProduct = req.body;
      const result = await bidsCollection.insertOne(newProduct);
      res.send(result);
    });

    app.delete("/bids/:id", async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await bidsCollection.deleteOne(query);
      res.send(result);
    });

    await client.db("admin").command({ ping: 1 });
    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!",
    );
  } finally {
  }
}

run().catch(console.dir);

app.get("/", (req, res) => {
  res.send("Hello Smart Server");
});

module.exports = app;
app.listen(port, () => {
  console.log(`Smart server is running on port ${port}`);
});
