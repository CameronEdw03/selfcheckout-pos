from connection import create_connection


class PausedTransactionError(Exception):
    pass


def manage_paused_transaction(user_id, action):
    connection = create_connection()

    if not connection:
        raise RuntimeError("Database connection failed.")

    cursor = None

    try:
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            "SELECT user_id FROM users WHERE user_id = %s FOR UPDATE",
            (user_id,)
        )

        if not cursor.fetchone():
            raise PausedTransactionError("User not found.")

        cursor.execute(
            "SELECT user_id FROM paused_transactions "
            "WHERE user_id = %s FOR UPDATE",
            (user_id,)
        )

        paused = cursor.fetchone()

        cursor.execute(
            "SELECT * FROM cart_items "
            "WHERE user_id = %s FOR UPDATE",
            (user_id,)
        )

        active_items = cursor.fetchall()

        if action == "pause":

            if paused:
                raise PausedTransactionError(
                    "You already have a paused transaction."
                )

            if not active_items:
                raise PausedTransactionError("Your cart is empty.")

            cursor.execute(
                "INSERT INTO paused_transactions (user_id) VALUES (%s)",
                (user_id,)
            )

            cursor.execute(
                """
                INSERT INTO paused_transaction_items
                    (user_id, product_id, quantity,
                     discounted_price, discount_reason, discounted_by)
                SELECT user_id, product_id, quantity,
                       discounted_price, discount_reason, discounted_by
                FROM cart_items
                WHERE user_id = %s
                """,
                (user_id,)
            )

            cursor.execute(
                "DELETE FROM cart_items WHERE user_id = %s",
                (user_id,)
            )

            message = "Transaction paused successfully."

        elif action == "resume":

            if not paused:
                raise PausedTransactionError(
                    "No paused transaction found."
                )

            if active_items:
                raise PausedTransactionError(
                    "Clear or complete your current cart before resuming."
                )

            cursor.execute(
                """
                SELECT product_id, SUM(quantity) AS quantity
                FROM paused_transaction_items
                WHERE user_id = %s
                GROUP BY product_id
                ORDER BY product_id
                """,
                (user_id,)
            )

            items = cursor.fetchall()

            if not items:
                raise PausedTransactionError(
                    "The paused transaction is empty."
                )

            for item in items:
                cursor.execute(
                    """
                    SELECT name, quantity
                    FROM products
                    WHERE product_id = %s
                    FOR UPDATE
                    """,
                    (item["product_id"],)
                )

                product = cursor.fetchone()

                if not product:
                    raise PausedTransactionError(
                        "A saved product is no longer available."
                    )

                if product["quantity"] < item["quantity"]:
                    raise PausedTransactionError(
                        f"Insufficient stock for {product['name']}."
                    )

            cursor.execute(
                """
                INSERT INTO cart_items
                    (user_id, product_id, quantity,
                     discounted_price, discount_reason, discounted_by)
                SELECT user_id, product_id, quantity,
                       discounted_price, discount_reason, discounted_by
                FROM paused_transaction_items
                WHERE user_id = %s
                """,
                (user_id,)
            )

            cursor.execute(
                "DELETE FROM paused_transactions WHERE user_id = %s",
                (user_id,)
            )

            message = "Transaction resumed successfully."

        else:
            raise ValueError("Invalid transaction action.")

        connection.commit()

        return {
            "success": True,
            "message": message
        }

    except Exception:
        connection.rollback()
        raise

    finally:
        if cursor is not None:
            cursor.close()

        connection.close()


def get_paused_transaction(user_id):
    connection = create_connection()

    if not connection:
        raise RuntimeError("Database connection failed.")

    cursor = None

    try:
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            """
            SELECT paused_at
            FROM paused_transactions
            WHERE user_id = %s
            """,
            (user_id,)
        )

        transaction = cursor.fetchone()

        return {
            "has_paused_transaction": transaction is not None,
            "paused_at": transaction["paused_at"] if transaction else None
        }

    finally:
        if cursor is not None:
            cursor.close()

        connection.close()