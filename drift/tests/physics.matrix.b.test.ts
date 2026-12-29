import { CARS } from "../src/data/cars";
import { defineNanMatrix } from "./nanMatrix";

defineNanMatrix(CARS.slice(Math.ceil(CARS.length / 2)), "вторая половина машин");
