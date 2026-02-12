#!/usr/bin/env node

import { Command } from "commander";

import { buildCommand } from "./commands/build";
import { createCommand } from "./commands/create";

const program = new Command();

program
  .name("fab")
  .description("Fab CLI - Create and manage AI-powered development workspaces")
  .version("0.1.0");

program.addCommand(createCommand);
program.addCommand(buildCommand);

program.parse();
