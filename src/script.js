/** Runs in the page: tools available to the user script. */
function createTools() {
  const wait = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

  async function find(selector) {
    for (let attempt = 0; attempt < 50; attempt++) {
      const element = document.querySelector(selector);
      if (element) return element;
      await wait(0.1);
    }
    throw new Error(`no element matches ${selector}`);
  }

  async function click(selector) {
    (await find(selector)).click();
  }

  async function type(selector, text) {
    const field = await find(selector);
    field.focus();
    for (const character of text) {
      // Goes around the value tracking of frameworks such as React.
      const { set } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value");
      set.call(field, field.value + character);
      field.dispatchEvent(new InputEvent("input", { bubbles: true, data: character, inputType: "insertText" }));
      await wait(0.08);
    }
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }

  return { wait, click, type };
}

const LEFT_PAGE = /navigated or closed|context was destroyed|Cannot find context/;

/** Run the user script in the page. Opening another page ends the script. */
export async function runScript(browser, script) {
  try {
    await browser.run(`(async ({ wait, click, type }) => {\n${script}\n})((${createTools})())`);
  } catch (error) {
    if (LEFT_PAGE.test(error.message)) return;
    throw new Error(`The script failed: ${error.message}`);
  }
}
