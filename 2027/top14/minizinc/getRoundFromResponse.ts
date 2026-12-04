// The API reports problems in the body ({ status: 'error', message }), so
// anything that isn't a round must stop the update before it is written.
export const getRoundFromResponse = ({
  number,
  httpStatus,
  body,
}: {
  number: number;
  httpStatus: number;
  body: any;
}) => {
  if (!Array.isArray(body?.journee?.matchs) || !body.journee.matchs.length) {
    throw new Error(
      `Round ${number}: HTTP ${httpStatus}, ${
        body?.message ?? 'no fixtures in response'
      }`,
    );
  }
  return body;
};
