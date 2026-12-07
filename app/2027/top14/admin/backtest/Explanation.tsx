// What a section is for and how to read its table
const Explanation = ({ why, read }: { why: string; read: string[] }) => (
  <div className="max-w-2xl flex flex-col gap-1 text-gray-600">
    <p>
      <span className="font-semibold">Why it is here:</span> {why}
    </p>
    <details>
      <summary className="cursor-pointer font-semibold">How to read it</summary>
      <ul className="list-disc pl-5 pt-1">
        {read.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </details>
  </div>
);

export default Explanation;
